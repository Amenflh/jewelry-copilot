"""AuthenticationManager: builds the right connector from environment configuration. Credentials come only from
`JIC_ODOO_*` variables, are never logged and never returned by any API."""
from ..connectors.odoo import JsonRpcOdooConnector, OdooConnector, OdooError
from ..connectors.odoo_mock import mock_connector
from ..core.config import get_settings


class AuthenticationManager:
    def __init__(self):
        self.settings = get_settings()

    @property
    def real_configured(self) -> bool:
        return self.settings.odoo_mode == "jsonrpc"

    def connector(self, *, inject_faults: bool = False) -> OdooConnector:
        if self.real_configured:
            if inject_faults:
                raise OdooError("Fault injection is only available with the mock connector")
            c = self.settings
            return JsonRpcOdooConnector(c.odoo_url, c.odoo_db, c.odoo_username, c.odoo_api_key)
        return mock_connector(inject_faults=inject_faults)
