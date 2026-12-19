"""Programmatic Alembic upgrade (used by the seed script and, optionally, API start-up)."""
from pathlib import Path

from alembic import command
from alembic.config import Config

from .config import BACKEND_DIR


def upgrade(revision: str = "head") -> None:
    cfg = Config(str(Path(BACKEND_DIR) / "alembic.ini"))
    cfg.set_main_option("script_location", str(Path(BACKEND_DIR) / "alembic"))
    command.upgrade(cfg, revision)
