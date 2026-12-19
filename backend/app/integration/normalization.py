"""DataNormalizer: converts validated Odoo values into analytical values. Floats from the ERP become exact `Decimal`
(4 places), dates become `date`, Odoo state vocabularies map to the analytical ones, units are checked."""
from datetime import date, datetime
from decimal import Decimal

from ..core.units import q

STATE_MO = {"confirmed": "planned", "draft": "planned", "progress": "in_progress", "done": "done"}
STATE_WO = {"pending": "planned", "ready": "planned", "progress": "in_progress", "done": "done"}


def dec(value, places: str = "0.0001") -> Decimal:
    if value in (None, False):
        raise ValueError("missing number")
    if isinstance(value, float):
        value = repr(value)          # repr is the shortest exact decimal text of the float
    return q(Decimal(str(value)), Decimal(places))


def dec_opt(value) -> Decimal | None:
    return None if value in (None, False) else dec(value)


def to_date(value) -> date:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    return datetime.fromisoformat(str(value)[:19]).date()


def date_opt(value) -> date | None:
    return None if value in (None, False) else to_date(value)


def to_dt(value) -> datetime | None:
    return None if value in (None, False) else datetime.fromisoformat(str(value)[:19])


def ref_id(value) -> int | None:
    """many2one [id, name] -> id; False -> None."""
    return None if value in (None, False) else int(value[0])


class DataNormalizer:
    """Stateless value conversions used by the handlers in `registry.py`."""
    dec, dec_opt, to_date, date_opt, to_dt, ref_id = staticmethod(dec), staticmethod(dec_opt), staticmethod(to_date), staticmethod(date_opt), staticmethod(to_dt), staticmethod(ref_id)
    mo_state = staticmethod(lambda s: STATE_MO[s])
    wo_state = staticmethod(lambda s: STATE_WO[s])
