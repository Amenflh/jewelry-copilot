from datetime import date
from typing import Annotated

from fastapi import Depends, Path, Query
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..services.dataset import Dataset, Filters

Code = Annotated[str, Query(pattern=r"^[A-Za-z0-9._/-]{1,40}$")]
Ref = Annotated[str, Path(pattern=r"^[A-Za-z0-9._/-]{2,40}$")]
Lang = Annotated[str, Query(pattern="^(fr|en)$")]


def filters(company_id: Annotated[int | None, Query(ge=1)] = None, date_from: date | None = None, date_to: date | None = None,
            material: Code | None = None, category: Annotated[str | None, Query(pattern="^(gold|silver)$")] = None,
            karat: Annotated[int | None, Query(ge=9, le=24)] = None, product: Code | None = None, supplier: Code | None = None,
            order: Code | None = None) -> Filters:
    return Filters(company_id, date_from, date_to, material, category, karat, product, supplier, order)


def dataset(f: Filters = Depends(filters), db: Session = Depends(get_db)) -> Dataset:
    return Dataset.cached(db, f.company_id)
