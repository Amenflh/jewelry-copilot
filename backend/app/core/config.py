"""Environment-based settings. No secrets are hardcoded."""
from datetime import date
from decimal import Decimal
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_prefix="JIC_", extra="ignore")

    database_url: str = f"sqlite:///{(BACKEND_DIR / 'demo.db').as_posix()}"
    @field_validator("database_url")
    @classmethod
    def _use_psycopg3(cls, url: str) -> str:
        """Hosted providers (Neon, Render...) hand out postgres:// URLs; SQLAlchemy needs the psycopg 3 driver name."""
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url

    # Frozen reference date so that "today" / "this week" stay reproducible in the demo.
    as_of_date: date = date(2026, 12, 18)
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Access control. With no key configured the API runs in open demo mode with `demo_role`.
    api_key_viewer: str = ""
    api_key_manager: str = ""
    api_key_admin: str = ""
    demo_role: str = "manager"

    # Business rules (documented in BUSINESS_KPIS.md)
    scale_tolerance_g: Decimal = Decimal("0.02")          # per weighing
    lot_count_tolerance_pct: Decimal = Decimal("0.02")    # stock count tolerance, % of theoretical stock
    stone_tolerance_ct: Decimal = Decimal("0.01")         # gemstone count tolerance per order
    stock_gap_high_pct: Decimal = Decimal("0.5")
    delay_medium_days: int = 5
    delay_high_days: int = 10
    delay_critical_days: int = 15
    supplier_variance_high_pct: Decimal = Decimal("1.0")
    supplier_variance_critical_pct: Decimal = Decimal("2.0")
    supplier_shortfall_mean_pct: Decimal = Decimal("0.3")
    supplier_shortfall_min_receipts: int = 3
    auto_migrate: bool = True
    critical_unexplained_pct: Decimal = Decimal("2.0")
    high_unexplained_pct: Decimal = Decimal("1.0")
    medium_unexplained_pct: Decimal = Decimal("0.5")
    consumption_deviation_medium_pct: Decimal = Decimal("8")
    consumption_deviation_high_pct: Decimal = Decimal("15")
    delay_grace_days: int = 1
    work_order_overrun_ratio: Decimal = Decimal("1.5")
    supplier_weight_variance_pct: Decimal = Decimal("0.5")
    quality_repeat_count: int = 2
    quality_repeat_window_days: int = 30
    isolation_forest_enabled: bool = True
    isolation_forest_contamination: float = 0.08

    # AI
    ollama_enabled: bool = True
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen2.5:3b"
    ollama_timeout_s: float = 60.0

    # Odoo: "mock" (demo data) or "jsonrpc" (authorized real instance, read-only)
    odoo_mode: str = "mock"
    odoo_url: str = ""
    odoo_db: str = ""
    odoo_username: str = ""
    odoo_api_key: str = ""
    odoo_page_size: int = 50


@lru_cache
def get_settings() -> Settings:
    return Settings()
