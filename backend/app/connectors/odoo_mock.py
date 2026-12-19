"""Loads the synthetic Odoo source (`data/odoo_demo_source.json`) for the MockOdooConnector.

The file is produced by `scripts/generate_odoo_source.py`. It is the stand-in for the ERP: the analytical database
only ever sees it through the connector interface. `inject_faults` adds malformed rows to demonstrate validation."""
import json
from functools import lru_cache
from pathlib import Path

from ..core.config import BACKEND_DIR
from .odoo import MockOdooConnector

SOURCE_FILE = Path(BACKEND_DIR) / "data" / "odoo_demo_source.json"


@lru_cache(maxsize=1)
def _load(path: str, mtime: float) -> dict[str, list[dict]]:
    return json.loads(Path(path).read_text(encoding="utf-8"))["records"]


def load_source(path: Path = SOURCE_FILE) -> dict[str, list[dict]]:
    if not path.exists():
        raise FileNotFoundError(f"Synthetic Odoo source missing: {path}. Run `python -m scripts.generate_odoo_source`.")
    return _load(str(path), path.stat().st_mtime)


def faulty(records: dict[str, list[dict]]) -> dict[str, list[dict]]:
    """Copy of the records plus malformed rows (missing id, bad many2one, negative id, negative weight, unknown unit)."""
    rec = {k: [dict(r) for r in v] for k, v in records.items()}
    rec["stock.move"] += [
        {"name": "FAULT-no-id", "state": "done"},
        {"id": 990001, "name": "FAULT-bad-many2one", "state": "done", "product_id": "g"},
        {"id": 990002, "name": "FAULT-negative-qty", "state": "done", "x_kind": "issue", "quantity": -5.0, "product_uom": [1, "g"], "x_lot_id": [1, "x"], "date": "2026-12-10", "write_date": "2026-12-10 12:00:00", "company_id": [1, "x"]},
        {"id": 990003, "name": "FAULT-bad-unit", "state": "done", "x_kind": "issue", "quantity": 5.0, "product_uom": [1, "lb"], "x_lot_id": [1, "x"], "date": "2026-12-10", "write_date": "2026-12-10 12:00:00", "company_id": [1, "x"]},
    ]
    rec["stock.lot"] += [{"id": -4, "name": "FAULT-negative-id", "product_id": [1, "x"]}]
    return rec


def mock_connector(*, inject_faults: bool = False, path: Path = SOURCE_FILE) -> MockOdooConnector:
    records = load_source(path)
    return MockOdooConnector(faulty(records) if inject_faults else records)
