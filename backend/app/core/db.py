from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import BigInteger, Numeric, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import TypeDecorator

from .config import get_settings


class Dec(TypeDecorator):
    """Exact Decimal (4 places). NUMERIC on PostgreSQL, scaled integer on SQLite
    (SQLite has no exact decimal type and would otherwise round through float)."""

    impl = Numeric
    cache_ok = True
    _SCALE = Decimal(10_000)

    def load_dialect_impl(self, dialect):
        if dialect.name == "sqlite":
            return dialect.type_descriptor(BigInteger())
        return dialect.type_descriptor(Numeric(18, 4))

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, float):
            raise TypeError("floats are not allowed for weights or money")
        value = Decimal(value).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        return int(value * self._SCALE) if dialect.name == "sqlite" else value

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if dialect.name == "sqlite":
            return (Decimal(value) / self._SCALE).quantize(Decimal("0.0001"))
        return Decimal(value)


class Base(DeclarativeBase):
    pass


def make_engine(url: str | None = None):
    url = url or get_settings().database_url
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False})
    # Serverless Postgres (Neon) closes idle connections and may sit behind PgBouncer in transaction mode:
    # test connections before use and do not rely on server-side prepared statements.
    return create_engine(url, connect_args={"prepare_threshold": None}, pool_pre_ping=True)


engine = make_engine()
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


_ro_engine = None


def readonly_session() -> Session:
    """Session for AI tools. Enforced read-only at three levels: DB flag (SQLite query_only /
    PostgreSQL READ ONLY transactions), and an ORM flush guard that raises on any pending write."""
    global _ro_engine
    if _ro_engine is None:
        _ro_engine = make_engine()
        if _ro_engine.dialect.name == "sqlite":
            @event.listens_for(_ro_engine, "connect")
            def _set_read_only(dbapi_conn, _):  # noqa: ANN001
                cur = dbapi_conn.cursor()
                cur.execute("PRAGMA query_only = ON")
                cur.close()
        else:
            # Per-transaction READ ONLY: a session-level SET would leak to other clients through a transaction pooler.
            _ro_engine = _ro_engine.execution_options(postgresql_readonly=True)
    session = Session(_ro_engine)

    @event.listens_for(session, "before_flush")
    def _block_writes(sess, ctx, instances):  # noqa: ANN001
        if sess.new or sess.dirty or sess.deleted:
            raise PermissionError("AI tools are read-only")
    return session


def get_db():
    with SessionLocal() as session:
        yield session
