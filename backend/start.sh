#!/bin/sh
set -e
python -m scripts.seed_demo
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
