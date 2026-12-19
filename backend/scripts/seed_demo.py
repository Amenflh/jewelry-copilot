"""Run from backend: python -m scripts.seed_demo [--reset] [--regenerate]

Builds the analytical database through the real pipeline: synthetic Odoo source -> extract -> validate -> normalize
-> load -> quality checks -> snapshot. `--regenerate` rebuilds the synthetic Odoo source file first."""
import argparse
import json

from app.connectors.odoo_mock import SOURCE_FILE
from app.core.db import SessionLocal
from app.models import Company
from app.services.bootstrap import build_analytical_db

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="drop and rebuild the analytical database")
    ap.add_argument("--regenerate", action="store_true", help="regenerate the synthetic Odoo source file")
    a = ap.parse_args()
    if a.regenerate and SOURCE_FILE.exists():
        SOURCE_FILE.unlink()
    from sqlalchemy import select
    if not a.reset:
        from app.core.migrate import upgrade
        upgrade()
        with SessionLocal() as db:
            if db.scalar(select(Company.id).limit(1)):
                print({"already_seeded": 1}); raise SystemExit(0)
    out = build_analytical_db(reset=True)
    print(json.dumps({k: out[k] for k in ("run_id", "status", "kind", "summary", "quality")}, default=str)[:1500])
