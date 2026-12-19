"""ExtractionService: paginated, incremental, read-only extraction from the connector."""
from collections.abc import Iterator
from typing import Any

from ..connectors.odoo import OdooConnector


class ExtractionService:
    def __init__(self, connector: OdooConnector, page_size: int = 50):
        self.connector, self.page_size = connector, page_size

    def count(self, model: str, watermark: str | None) -> int:
        return self.connector.count(model, self._domain(watermark))

    @staticmethod
    def _domain(watermark: str | None) -> list:
        # '>=' (not '>') so rows sharing the last timestamp are never skipped; unchanged rows are filtered by checksum.
        return [("write_date", ">=", watermark)] if watermark else []

    def pages(self, model: str, watermark: str | None = None) -> Iterator[list[dict[str, Any]]]:
        offset, domain = 0, self._domain(watermark)
        while True:
            page = self.connector.search_read(model, domain=domain, offset=offset, limit=self.page_size, order="id")
            if not page:
                return
            yield page
            offset += len(page)
            if len(page) < self.page_size:
                return
