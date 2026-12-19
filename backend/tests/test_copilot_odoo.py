import json

import httpx
import pytest

from app.ai import graph, intents, llm
from app.ai.tools import TOOLS, run_tool
from app.connectors.odoo import JsonRpcOdooConnector, MockOdooConnector, OdooError
from app.core.db import readonly_session
from app.models import Company

QUESTIONS = ["Which manufacturing orders had the highest unexplained gold discrepancies this week, and what are the possible causes?",
             "What is the current production status?", "Trace gold lot AU24-0318", "Explain why MO-2026-0007 was flagged",
             "What is the average yield for 18K gold?", "Which production orders are delayed?", "Summarize quality problems this month",
             "Quels ordres ont les plus grands écarts de poids cette semaine ?", "Quel est le rendement moyen de l'or 18K ?", "Pourquoi MO-2026-0007 est signalé ?",
             "Trace le lot AU24-0318", "Quels ordres sont en retard ?", "Résume les problèmes qualité ce mois",
             "Which suppliers deliver less weight than declared?", "Quelle est la consommation d'or par titrage et le stock disponible ?", "What is the material utilization and recovered scrap?"]


@pytest.mark.parametrize("q", QUESTIONS)
def test_answers_contain_only_backend_numbers(q):
    g = graph.build_graph()
    out = g.invoke({"question": q, "lang": None, "use_llm": False, "company_id": None, "steps": []})
    assert out["answer"] and out["intent"] != "unknown"
    assert llm.numbers_in(out["answer"]) <= llm.evidence_numbers(out["result"]), q
    assert {r for r in llm.evidence_refs(out["answer"])} <= llm.evidence_refs(out["result"]) | {"AU24-0318", "MO-2026-0007"}


def test_week_question_finds_the_critical_order_and_cites_it():
    out = graph.ask(QUESTIONS[0])
    assert "MO-2026-0007" in out["answer"] and "MO-2026-0007" in out["evidence"] and out["mode"] == "deterministic"
    assert [s["node"] for s in out["steps"]] == ["classify_intent", "select_tool", "run_tool", "validate_evidence", "generate_answer"]


def test_language_follows_question():
    assert graph.ask("Trace le lot AU24-0318")["language"] == "fr"
    assert graph.ask("Trace lot AU24-0318")["language"] == "en"


def test_unknown_and_missing_records():
    assert graph.ask("blah blah")["intent"] == "unknown"
    assert "No record" in graph.ask("Trace lot AU18-9999", lang="en")["answer"]
    assert graph.ask("explain MO-2026-0001", lang="en")["answer"]


def test_guard_rejects_invented_figures_and_refs():
    facts = {"reference": "MO-2026-0007", "unexplained_g": "4.3606"}
    assert llm.guard("The gap deserves a scale check.", facts)
    assert not llm.guard("The loss is 12 grams.", facts)
    assert not llm.guard("Check MO-2026-0099 too.", facts)
    assert llm.guard("Unexplained 4.36060 g", facts)


def test_tools_are_allowlisted_and_read_only(ds):
    assert set(TOOLS) == {"get_production_kpis", "trace_material_lot", "analyze_weight_variance", "list_production_anomalies", "get_order_details", "get_quality_statistics", "get_material_statistics", "get_supplier_performance"}
    with pytest.raises(PermissionError):
        run_tool("execute_sql", ds, {"sql": "DROP TABLE company"})
    assert run_tool("trace_material_lot", ds, {"reference": "x'; DROP TABLE lot;--"})["error"] == "invalid_lot_reference"
    s = readonly_session()
    s.add(Company(name="x", country="FR"))
    with pytest.raises(PermissionError):
        s.commit()
    s.rollback()
    with pytest.raises(Exception):
        s.connection().exec_driver_sql("DELETE FROM company")
    s.close()


def test_intent_extraction():
    assert intents.extract_params("lot au24-318", __import__("datetime").date(2026, 12, 18))["reference"] == "AU24-0318"
    p = intents.extract_params("gold 18K this week", __import__("datetime").date(2026, 12, 18))
    assert p["karat"] == 18 and p["date_from"] == "2026-12-14"


def test_copilot_endpoint_audited(client):
    r = client.post("/api/v1/copilot/ask", json={"question": "production status", "lang": "en"}).json()
    assert r["intent"] == "status"
    assert client.post("/api/v1/copilot/ask", json={"question": "x" * 600}).status_code == 422
    assert client.get("/api/v1/copilot/status").json()["ollama"]["available"] is False


# ---- Odoo -------------------------------------------------------------------------------------------
def test_mock_connector_paginates_and_is_allowlisted():
    c = MockOdooConnector({"stock.lot": [{"id": i} for i in range(1, 8)]})
    assert c.count("stock.lot") == 7 and len(c.search_read("stock.lot", offset=5, limit=5)) == 2
    with pytest.raises(ValueError):
        c.search_read("res.users")
    with pytest.raises(ValueError):
        c.search_read("stock.lot", limit=10_000)


def _rpc(handler):
    return httpx.MockTransport(handler)


def test_jsonrpc_connector_reads_only():
    calls = []

    def handler(req):
        body = json.loads(req.content)["params"]
        calls.append((body["service"], body["method"]))
        if body["method"] == "authenticate":
            return httpx.Response(200, json={"result": 7})
        if body["method"] == "version":
            return httpx.Response(200, json={"result": {"server_version": "18.0"}})
        method = body["args"][4]
        return httpx.Response(200, json={"result": 3 if method == "search_count" else [{"id": 1, "name": "x"}]})

    c = JsonRpcOdooConnector("https://odoo.example.test", "db", "user", "key", transport=_rpc(handler))
    assert c.ping()["version"] == "18.0" and c.count("stock.lot") == 3 and c.search_read("stock.lot", limit=1)[0]["id"] == 1
    with pytest.raises(OdooError):
        c._call("stock.lot", "write", [[1], {"name": "z"}])
    with pytest.raises(OdooError):
        c._call("stock.lot", "unlink", [[1]])
    with pytest.raises(ValueError):
        c.count("res.users")
    assert not any(m in ("write", "unlink", "create") for _, m in calls)


def test_jsonrpc_requires_https_and_credentials():
    with pytest.raises(OdooError):
        JsonRpcOdooConnector("http://odoo.example.com", "db", "u", "k")
    with pytest.raises(OdooError):
        JsonRpcOdooConnector("https://odoo.example.com", "", "u", "k")


def test_sales_and_shop_questions_get_an_honest_scope_answer(client):
    """The interview's own example (finished-goods stock per shop) is outside the loaded data: say so, never improvise a number."""
    for q, lang in (("Combien de bagues en or 18 carats en stock à la boutique de Tunis ?", "fr"), ("How many rings are in stock at the Tunis shop?", "en")):
        r = client.post("/api/v1/copilot/ask", json={"question": q}).json()
        assert r["intent"] == "out_of_scope" and r["language"] == lang
        assert "Odoo" in r["answer"] and not any(ch.isdigit() for ch in r["answer"].replace("Odoo", ""))
    r = client.post("/api/v1/copilot/ask", json={"question": "Quelles matières sont en rupture ?"}).json()
    assert r["intent"] == "materials" and r["evidence"]
