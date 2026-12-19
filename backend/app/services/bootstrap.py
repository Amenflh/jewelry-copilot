"""Builds the analytical database the way production would: empty schema, then the integration pipeline."""
from sqlalchemy.orm import Session

from ..connectors.odoo_mock import SOURCE_FILE
from ..core.db import Base, engine


def reset_schema() -> None:
    from ..core.migrate import upgrade

    Base.metadata.drop_all(engine)
    with engine.begin() as conn:
        conn.exec_driver_sql("DROP TABLE IF EXISTS alembic_version")
    upgrade()


def ensure_source() -> None:
    if not SOURCE_FILE.exists():
        import subprocess
        import sys

        from ..core.config import BACKEND_DIR
        subprocess.run([sys.executable, "-m", "scripts.generate_odoo_source"], cwd=BACKEND_DIR, check=True)


def build_analytical_db(*, reset: bool = True) -> dict:
    from ..integration.auth import AuthenticationManager
    from ..integration.sync import SynchronizationManager

    ensure_source()
    if reset:
        reset_schema()
    else:
        from ..core.migrate import upgrade
        upgrade()
    with Session(engine) as db:
        return SynchronizationManager(db, AuthenticationManager().connector()).run(kind="full", triggered_by="seed")
