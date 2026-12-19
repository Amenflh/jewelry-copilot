"""ETLProcessor: validate -> normalize -> resolve references -> upsert into the analytical tables.

Keys: every analytical row keeps (source_model, source_id) = the operational Odoo identity; its own `id` is internal.
Re-running with the same records changes nothing (idempotent upsert); unchanged records are detected by checksum."""
import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import SourceRecord
from .normalization import to_dt
from .registry import BY_MODEL, Handler
from .validation import DataValidator, RecordRejected


@dataclass
class ModelResult:
    model: str
    fetched: int = 0
    stored: int = 0
    unchanged: int = 0
    rejected: int = 0
    pages: int = 0
    reasons: dict[str, int] = field(default_factory=dict)
    max_write_date: str | None = None

    def reject(self, reason: str) -> None:
        self.rejected += 1
        self.reasons[reason] = self.reasons.get(reason, 0) + 1


class ETLProcessor:
    def __init__(self, db: Session):
        self.db = db
        self.validator = DataValidator()
        self._idmaps: dict[str, dict[int, int]] = {}

    def _idmap(self, h: Handler) -> dict[int, int]:
        if h.key not in self._idmaps:
            rows = self.db.execute(select(h.cls.source_id, h.cls.id).where(h.cls.source_model == h.model, h.cls.source_id.is_not(None))).all()
            self._idmaps[h.key] = {sid: iid for sid, iid in rows}
        return self._idmaps[h.key]

    def _staged(self, model: str) -> dict[int, SourceRecord]:
        return {r.source_id: r for r in self.db.scalars(select(SourceRecord).where(SourceRecord.model == model))}

    def process_page(self, model: str, rows: list[dict], result: ModelResult, staged: dict[int, SourceRecord], existing: dict[str, dict[int, object]]) -> None:
        from .registry import BY_KEY

        for raw in rows:
            result.fetched += 1
            try:
                rec = self.validator.validate(model, raw)
            except RecordRejected as exc:
                result.reject(str(exc))
                continue
            payload = json.loads(json.dumps(rec, sort_keys=True, default=str))
            checksum = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
            prior = staged.get(rec["id"])
            if prior is not None and prior.checksum == checksum:
                result.unchanged += 1
                self._track(result, rec)
                continue
            handlers = [h for h in BY_MODEL[model] if h.accepts(rec)]
            if not handlers:
                result.reject("no analytical target for this record")
                continue
            try:
                with self.db.begin_nested():
                    for h in handlers:
                        attrs, refs = h.build(rec)
                        for attr, (key, odoo_id, required) in refs.items():
                            if odoo_id is None:
                                if required:
                                    raise RecordRejected(f"{attr}: reference is empty")
                                attrs[attr] = None
                                continue
                            internal = self._idmap(BY_KEY[key]).get(odoo_id)
                            if internal is None:
                                raise RecordRejected(f"{attr}: unresolved reference to {BY_KEY[key].model} #{odoo_id}")
                            attrs[attr] = internal
                        obj = existing.setdefault(h.key, {}).get(rec["id"]) or self._find(h, rec["id"])
                        attrs.update(source_model=h.model, source_id=rec["id"], source_write_date=to_dt(rec.get("write_date")))
                        if obj is None:
                            obj = h.cls(**attrs)
                            self.db.add(obj)
                        else:
                            for k, v in attrs.items():
                                setattr(obj, k, v)
                        self.db.flush()
                        existing[h.key][rec["id"]] = obj
                        self._idmap(h)[rec["id"]] = obj.id
            except RecordRejected as exc:
                result.reject(str(exc)[:100])
                continue
            except IntegrityError:
                result.reject("duplicate business key")
                continue
            except (KeyError, ValueError, TypeError, ArithmeticError) as exc:
                result.reject(f"normalization: {type(exc).__name__}: {str(exc)[:60]}")
                continue
            if prior is None:
                row = SourceRecord(model=model, source_id=rec["id"], payload=payload, checksum=checksum)
                self.db.add(row)
                staged[rec["id"]] = row
            else:
                prior.payload, prior.checksum = payload, checksum
                prior.synced_at = datetime.now(timezone.utc).replace(tzinfo=None)
            result.stored += 1
            self._track(result, rec)

    def _find(self, h: Handler, source_id: int):
        return self.db.scalar(select(h.cls).where(h.cls.source_model == h.model, h.cls.source_id == source_id))

    @staticmethod
    def _track(result: ModelResult, rec: dict) -> None:
        wd = rec.get("write_date")
        if wd and (result.max_write_date is None or str(wd) > result.max_write_date):
            result.max_write_date = str(wd)
