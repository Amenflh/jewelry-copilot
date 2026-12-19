"""Read-only Odoo 18 connector contract, a credential-free mock, and a JSON-RPC adapter for an AUTHORIZED instance.

Standard Odoo model/field names are ASSUMPTIONS to be confirmed against the real configuration: no custom
module or custom field is assumed. Nothing here writes to Odoo or touches its database directly."""
from abc import ABC, abstractmethod
from typing import Any

import httpx

from ..core.config import get_settings

# Ordered by load dependency. `x_*` models are SIMULATED stand-ins for data without a standard Odoo model.
ALLOWED_MODELS = (
    "res.company", "res.partner", "product.product", "mrp.workcenter", "stock.lot", "x_gemstone", "x_certificate", "purchase.order",
    "stock.picking", "mrp.bom", "mrp.production", "mrp.workorder", "stock.move", "x_weight.measurement", "quality.check",
    "x_finished.product", "x_product.serial",
)
READ_ONLY_METHODS = frozenset({"search_read", "search_count", "fields_get", "read"})
MAX_PAGE = 500


class OdooError(RuntimeError):
    pass


def check_model(model: str) -> None:
    if model not in ALLOWED_MODELS:
        raise ValueError(f"Odoo model is not allowlisted: {model}")


def check_page(offset: int, limit: int) -> None:
    if offset < 0 or limit < 1 or limit > MAX_PAGE:
        raise ValueError(f"Invalid pagination; offset >= 0 and 1 <= limit <= {MAX_PAGE}")


class OdooConnector(ABC):
    mode: str = "abstract"
    is_demo: bool = True

    @abstractmethod
    def ping(self) -> dict[str, Any]:
        """Check reachability/authentication without reading business data."""

    @abstractmethod
    def count(self, model: str, domain: list | None = None) -> int: ...

    @abstractmethod
    def search_read(self, model: str, *, domain: list | None = None, fields: list[str] | None = None,
                    offset: int = 0, limit: int = 50, order: str = "id") -> list[dict[str, Any]]: ...


def _matches(row: dict, domain: list | None) -> bool:
    """Minimal Odoo domain support for the mock: ('field', '>' | '>=' | '=' | '!=', value) triples, AND-ed."""
    for cond in domain or []:
        field, op, value = cond
        have = row.get(field)
        if have is None or have is False:
            return False
        if op == ">" and not have > value or op == ">=" and not have >= value or op == "=" and have != value or op == "!=" and have == value:
            return False
        if op not in (">", ">=", "=", "!="):
            raise ValueError(f"Unsupported domain operator in mock: {op}")
    return True


class MockOdooConnector(OdooConnector):
    """Serves Odoo-shaped dictionaries from memory. Needs no credentials and no network."""
    mode, is_demo = "mock", True

    def __init__(self, records: dict[str, list[dict[str, Any]]] | None = None):
        self.records = records or {}

    def ping(self) -> dict[str, Any]:
        return {"ok": True, "mode": self.mode, "server": "MockOdooConnector (demo data, no network)", "version": "18.0 (simulated)"}

    def _rows(self, model: str, domain: list | None) -> list[dict[str, Any]]:
        check_model(model)
        return [r for r in self.records.get(model, []) if _matches(r, domain)]

    def count(self, model: str, domain: list | None = None) -> int:
        return len(self._rows(model, domain))

    def search_read(self, model, *, domain=None, fields=None, offset=0, limit=50, order="id"):
        check_page(offset, limit)
        rows = self._rows(model, domain)
        page = [dict(r) for r in rows[offset:offset + limit]]
        if fields:
            page = [{k: v for k, v in r.items() if k in fields or k == "id"} for r in page]
        return page


class JsonRpcOdooConnector(OdooConnector):
    """Odoo external API over /jsonrpc, authenticating with a user API key. Only read methods are callable.
    NOT validated against a real instance in this prototype (no access); see ODOO_INTEGRATION.md."""
    mode, is_demo = "jsonrpc", False

    def __init__(self, url: str, db: str, username: str, api_key: str, *, timeout: float = 20.0, transport: httpx.BaseTransport | None = None):
        if not (url and db and username and api_key):
            raise OdooError("Odoo URL, database, username and API key are all required")
        host = httpx.URL(url).host
        if not url.startswith("https://") and host not in ("localhost", "127.0.0.1"):
            raise OdooError("An https:// URL is required for non-local Odoo instances")
        self._url, self._db, self._user, self._key = url.rstrip("/") + "/jsonrpc", db, username, api_key
        self._client = httpx.Client(timeout=timeout, transport=transport)
        self._uid: int | None = None

    def _rpc(self, service: str, method: str, args: list) -> Any:
        payload = {"jsonrpc": "2.0", "method": "call", "params": {"service": service, "method": method, "args": args}, "id": 1}
        try:
            resp = self._client.post(self._url, json=payload)
            resp.raise_for_status()
            body = resp.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise OdooError(f"Odoo request failed: {type(exc).__name__}") from exc
        if "error" in body:
            raise OdooError("Odoo returned an error: " + str(body["error"].get("data", {}).get("name", "unknown"))[:120])
        return body.get("result")

    def _login(self) -> int:
        if self._uid is None:
            uid = self._rpc("common", "authenticate", [self._db, self._user, self._key, {}])
            if not uid:
                raise OdooError("Odoo authentication failed")
            self._uid = int(uid)
        return self._uid

    def _call(self, model: str, method: str, args: list, kwargs: dict | None = None) -> Any:
        check_model(model)
        if method not in READ_ONLY_METHODS:
            raise OdooError(f"Method not allowed (read-only connector): {method}")
        return self._rpc("object", "execute_kw", [self._db, self._login(), self._key, model, method, args, kwargs or {}])

    def ping(self) -> dict[str, Any]:
        info = self._rpc("common", "version", [])
        self._login()
        return {"ok": True, "mode": self.mode, "server": self._url, "version": info.get("server_version") if isinstance(info, dict) else None}

    def count(self, model: str, domain: list | None = None) -> int:
        return int(self._call(model, "search_count", [domain or []]))

    def search_read(self, model, *, domain=None, fields=None, offset=0, limit=50, order="id"):
        check_page(offset, limit)
        kwargs: dict[str, Any] = {"offset": offset, "limit": limit, "order": order}
        if fields:
            kwargs["fields"] = fields
        return self._call(model, "search_read", [domain or []], kwargs)


def get_connector(*, inject_faults: bool = False) -> OdooConnector:
    """Mock by default. The real adapter is used only when JIC_ODOO_MODE=jsonrpc and credentials are configured."""
    from ..integration.auth import AuthenticationManager

    return AuthenticationManager().connector(inject_faults=inject_faults)
