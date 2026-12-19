import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="jic_test_"))
os.environ["JIC_DATABASE_URL"] = f"sqlite:///{(_tmp / 'test.db').as_posix()}"
os.environ["JIC_OLLAMA_ENABLED"] = "false"
for k in ("JIC_API_KEY_VIEWER", "JIC_API_KEY_MANAGER", "JIC_API_KEY_ADMIN"):
    os.environ.pop(k, None)

import pytest  # noqa: E402

from app.core.db import SessionLocal  # noqa: E402
from app.services.dataset import Dataset  # noqa: E402
from app.services.bootstrap import build_analytical_db  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def seeded():
    return build_analytical_db(reset=True)


@pytest.fixture()
def db():
    with SessionLocal() as s:
        yield s


@pytest.fixture()
def ds(db):
    return Dataset(db)


@pytest.fixture(scope="session")
def client(seeded):
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c
