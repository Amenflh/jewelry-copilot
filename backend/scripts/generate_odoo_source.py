"""Generate the synthetic Odoo source file (`data/odoo_demo_source.json`) deterministically.

Runs the synthetic data generator on a THROWAWAY database, exports it in Odoo shape, then discards it.
The analytical database is untouched: it is filled by the integration pipeline (`python -m scripts.seed_demo`)."""
import json
import os
import sys
import tempfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="jic_src_")) / "scratch.db"
os.environ["JIC_DATABASE_URL"] = f"sqlite:///{tmp.as_posix()}"      # must be set before the app is imported
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy.orm import Session  # noqa: E402

from app.connectors.odoo_export import export_records  # noqa: E402
from app.connectors.odoo_mock import SOURCE_FILE  # noqa: E402
from app.core.db import engine  # noqa: E402
from app.services.seed import seed_database  # noqa: E402


def main() -> None:
    counts = seed_database(reset=True)
    with Session(engine) as db:
        records = export_records(db)
    SOURCE_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {"_notice": "SYNTHETIC / FICTIONAL Odoo-shaped data for demonstration. Not SOFABI data. x_* models are simulated.", "records": records}
    SOURCE_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    engine.dispose()
    print({"written": str(SOURCE_FILE), **{k: len(v) for k, v in records.items()}, "generator": counts})


if __name__ == "__main__":
    main()
