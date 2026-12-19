FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8000
# Applies Alembic migrations on first start (JIC_AUTO_MIGRATE) ; build the analytical DB through the ETL pipeline: docker compose run --rm backend python -m scripts.seed_demo --reset
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
