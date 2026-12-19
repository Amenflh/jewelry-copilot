# Jewelry Intelligence Copilot

**FR** — Prototype de démonstration d'une couche d'intelligence industrielle pour la joaillerie, pensé pour **compléter** Odoo 18 et l'écosystème SOFABI / Brothers Business Intelligence (Aristote, Ptolémée, Darwin) — **sans les remplacer**. Toutes les données sont **fictives** ; aucun accès réel à SOFABI, BBI ou Odoo n'est utilisé.

**EN** — Demonstration prototype of an industrial-intelligence layer for jewelry manufacturing, designed to **complement** Odoo 18 and the SOFABI / Brothers Business Intelligence ecosystem (Aristote, Ptolemee, Darwin) — **not replace** it. All data is **fictional**; no real SOFABI, BBI or Odoo access is used.

## Ce que fait le produit / What it does

| FR | EN |
|---|---|
| Tableau de bord exécutif (KPI calculés côté backend, formule visible) | Executive dashboard (backend-computed KPIs, visible formulas) |
| Traçabilité lot → mouvements → ordres → produits finis → expédition (frise chronologique) | Lot → movements → orders → finished goods → shipment traceability (timeline) |
| Rapprochement de poids déterministe (g / ct, 1 ct = 0,2 g), jamais « tout est fraude » | Deterministic weight reconciliation (g / ct, 1 ct = 0.2 g), never "everything is fraud" |
| Détection d'anomalies transparente (règles + Isolation Forest informatif) | Transparent anomaly detection (rules + informative Isolation Forest) |
| Copilote LangGraph + Ollama, repli déterministe, chiffres uniquement issus d'outils lecture seule | LangGraph + Ollama copilot, deterministic fallback, figures only from read-only tools |
| Chaîne Odoo (source fictive) → intégration Python (validation, ETL, synchro incrémentale, qualité des données) → base analytique PostgreSQL, historique des synchronisations | Odoo (synthetic source) → Python integration (validation, ETL, incremental sync, data quality) → PostgreSQL analytical DB, sync history |
| Matières (stock, utilisation), performance fournisseurs, rapport de direction exportable | Materials (stock, utilization), supplier performance, exportable management report |
| Chaîne de valeur Odoo (Purchase, MRP, Quality, Inventory, Maintenance, Accounting) avec chiffres en direct, page IA (agents, ML, reporting), inspection visuelle `/vision` (analyse d'image classique, proposition quality.check), prévisions à 12 mois `/forecast` (revenus, collections, matières ; modèle entraîné sur un jeu de données public réel), simulateur de seuils, palette Ctrl K, dictée vocale | Odoo value chain (Purchase, MRP, Quality, Inventory, Maintenance, Accounting) with live figures, AI page (agents, ML, reporting), visual inspection `/vision` (classical image analysis, quality.check proposal), 12-month forecasts `/forecast` (revenue, collections, raw materials; model trained on a real public dataset), threshold simulator, Ctrl K palette, voice input |
| Interface bilingue FR/EN, thème clair et sombre, présentation intégrée (`/presentation`) | Bilingual FR/EN UI, light and dark theme, built-in presentation (`/presentation`) |

## Démarrage local / Local start (Windows PowerShell)

Prérequis / Prerequisites : Python 3.12, Node 20+, (optionnel/optional) Ollama + `ollama pull qwen2.5:3b`, (optionnel/optional) Docker.

**1. Backend** (depuis / from `backend`)

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m scripts.seed_demo --reset      # source Odoo fictive → pipeline d'intégration → base analytique (reproductible)
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

Docs interactives / interactive docs : <http://127.0.0.1:8000/docs>

**2. Frontend** (depuis / from `frontend`)

```powershell
npm install
npm run dev          # ou / or: npm run build && npm start
```

`BACKEND_URL` (défaut / default `http://127.0.0.1:8000`) : le serveur Next relaie `/api/v1/*` vers l'API, le site marche donc depuis `localhost`, l'adresse réseau ou toute autre machine / Next proxies `/api/v1/*` to the API, so the site works from localhost, the network address or any other host.

Interface : <http://localhost:3000>

**3. Tests**

```powershell
cd backend
.\.venv\Scripts\python -m pytest -q
```

**Docker (PostgreSQL)** : `docker compose up --build`, puis / then `docker compose run --rm backend python -m scripts.seed_demo --reset`.

## Configuration

Copier `.env.example` vers `backend/.env`. Variables préfixées `JIC_`. Sans clé API configurée, l'API est en **mode démo ouvert** (affiché dans l'interface). Avec au moins une clé (`JIC_API_KEY_VIEWER|MANAGER|ADMIN`), l'en-tête `X-API-Key` est obligatoire.

## Documentation

`ARCHITECTURE.md` · `DATABASE_SCHEMA.md` · `DATA_INTEGRATION.md` · `ODOO_CONNECTOR.md` · `BUSINESS_KPIS.md` · `AI_AGENT_ARCHITECTURE.md` · `SECURITY.md` · `DEVELOPMENT_ROADMAP.md` · `DEMO_SCENARIO.md` · `INTERVIEW_GUIDE.md`

## Limites / Limitations

FR : données synthétiques ; mappings Odoo = hypothèses standard à confirmer ; adaptateur JSON-RPC réel non testé contre une instance ; seuils métier à calibrer avec l'atelier ; SQLite en local, PostgreSQL via Docker.
EN: synthetic data; Odoo mappings are standard-model assumptions to confirm; the real JSON-RPC adapter is untested against a live instance; business thresholds need calibration with the workshop; SQLite locally, PostgreSQL via Docker.
