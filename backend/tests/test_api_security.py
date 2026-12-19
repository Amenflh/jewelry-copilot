import pytest

from app.core import config


def test_health_is_public_and_labels_demo(client):
    r = client.get("/api/v1/health").json()
    assert r["status"] == "ok" and r["data_mode"] == "DEMO DATA"


def test_core_endpoints(client):
    assert client.get("/api/v1/kpis").json()["orders"]["total"] >= 50
    t = client.get("/api/v1/traceability/lots/AU24-0318?lang=en").json()
    assert t["reference"] == "AU24-0318" and t["timeline"]
    r = client.get("/api/v1/reconciliation/orders/MO-2026-0007").json()
    assert r["classification"] == "unexplained_discrepancy" and r["formulas"] and r["evidence"]
    assert client.get("/api/v1/anomalies?severity=critical").json()["count"] >= 1
    assert client.get("/api/v1/production/orders?limit=5").json()["count"] == 5
    assert client.get("/api/v1/quality/statistics").json()["checks"] >= 30
    assert client.get("/api/v1/meta").json()["companies"]


def test_bilingual_text(client):
    fr = client.get("/api/v1/anomalies?lang=fr&rule=WEIGHT_UNEXPLAINED").json()["items"][0]["title"]
    en = client.get("/api/v1/anomalies?lang=en&rule=WEIGHT_UNEXPLAINED").json()["items"][0]["title"]
    assert fr != en


@pytest.mark.parametrize("path,code", [("/api/v1/traceability/lots/NOPE-0001", 404), ("/api/v1/production/orders/MO-9999-9999", 404),
                                       ("/api/v1/traceability/lots/a%27%3B%20DROP", 422), ("/api/v1/anomalies?severity=bogus", 422), ("/api/v1/kpis?lang=de", 422)])
def test_validation_and_not_found(client, path, code):
    assert client.get(path).status_code == code


def test_cors_is_restricted(client):
    ok = client.get("/api/v1/health", headers={"Origin": "http://localhost:3000"})
    bad = client.get("/api/v1/health", headers={"Origin": "http://evil.example"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-origin" not in bad.headers


def test_api_key_roles(client, monkeypatch):
    monkeypatch.setenv("JIC_API_KEY_VIEWER", "v-key"); monkeypatch.setenv("JIC_API_KEY_MANAGER", "m-key"); monkeypatch.setenv("JIC_API_KEY_ADMIN", "a-key")
    config.get_settings.cache_clear()
    try:
        assert client.get("/api/v1/kpis").status_code == 401
        assert client.get("/api/v1/kpis", headers={"X-API-Key": "wrong"}).status_code == 401
        assert client.get("/api/v1/kpis", headers={"X-API-Key": "v-key"}).status_code == 200
        assert client.post("/api/v1/sources/sync/stock.lot", headers={"X-API-Key": "v-key"}).status_code == 403
        assert client.post("/api/v1/sources/sync/stock.lot", headers={"X-API-Key": "m-key"}).status_code == 200
        assert client.get("/api/v1/audit", headers={"X-API-Key": "m-key"}).status_code == 403
        assert client.get("/api/v1/audit", headers={"X-API-Key": "a-key"}).json()["items"]
        assert client.get("/api/v1/health").status_code == 200
    finally:
        monkeypatch.undo(); config.get_settings.cache_clear()


def test_sync_validation_and_logs(client):
    r = client.post("/api/v1/sources/sync/stock.move?kind=full&inject_faults=true").json()
    res = r["results"][0]
    assert r["status"] == "partial" and res["rejected"] == 4 and res["pages"] > 1
    assert client.post("/api/v1/sources/sync/res.users").status_code == 422
    again = client.post("/api/v1/sources/sync/stock.lot?kind=full").json()["results"][0]
    again2 = client.post("/api/v1/sources/sync/stock.lot?kind=full").json()["results"][0]
    assert again2["stored"] == 0 and again2["unchanged"] == again["fetched"]
    s = client.get("/api/v1/sources").json()
    assert s["data_mode"] == "DEMO DATA" and s["last_run"]["logs"] and "stock.lot" in s["staged"] and s["staged"]["stock.lot"]["watermark"]
