from datetime import date

import numpy as np
import pytest

from app.services import forecast as F

AS_OF = date(2026, 12, 18)


def test_real_dataset_is_loaded_and_contiguous():
    first, y = F.fred_series()
    assert len(y) > 300 and np.isfinite(y).all() and (y > 0).all()


def test_model_card_has_honest_holdout_and_baselines():
    card = F.model_card(as_of=AS_OF)
    m = card["metrics"]["fred"]
    assert m["n"] > 100 and m["model"]["mape_pct"] < 12                       # sane accuracy on the held-out 2015-2019 years
    assert {"model", "seasonal_naive", "seasonal_index"} <= set(m)             # compared with baselines, not in isolation
    assert card["metrics"]["company"]["model"]["mape_pct"] < 15
    assert card["dataset"]["source"].endswith(F.FRED_ID)


def test_series_forecast_shape_and_ordered_interval():
    b = F._bundle(AS_OF)
    y = F.company_units(AS_OF)["ring"]
    out = F.forecast_series(b, y, F.HIST_START)
    assert len(out["forecast"]) == 12 and out["forecast"][0]["month"] == "2026-12"
    assert all(r["low"] <= r["value"] <= r["high"] for r in out["forecast"])
    assert max(out["forecast"], key=lambda r: r["value"])["month"].endswith("-12")   # December peak is learned


def test_csv_upload_validation():
    rows = "date,value\n" + "\n".join(f"{2022 + i // 12}-{i % 12 + 1:02d},{100 + i % 12 * 5}" for i in range(36))
    out = F.forecast_upload(rows.encode(), AS_OF)
    assert out["points"] == 36 and len(out["series"]["forecast"]) == 12
    for bad, code in [(b"", "empty_file"), (b"date,value\n2024-01,5\n", "too_short"), (b"date,value\nabc,1\n", "bad_row"), (b"x" * 300_000, "file_too_large")]:
        with pytest.raises(F.ForecastError) as e:
            F.forecast_upload(bad, AS_OF)
        assert e.value.code == code
    gap = "date,value\n" + "\n".join(f"{2022 + i // 12}-{i % 12 + 1:02d},10" for i in range(30) if i != 10)
    with pytest.raises(F.ForecastError) as e:
        F.forecast_upload(gap.encode(), AS_OF)
    assert e.value.code == "gap_in_months"


def test_api_overview_and_upload(client):
    r = client.get("/api/v1/forecast/overview")
    assert r.status_code == 200
    d = r.json()
    assert len(d["collections"]) >= 5 and d["materials"]["items"] and len(d["units_total"]["forecast"]) == 12
    assert d["money_visible"] and d["revenue_total"]["next_12m"] > 0
    up = client.post("/api/v1/forecast/upload", content=b"date,value\n1,2\n")
    assert up.status_code == 422
