# syntax=docker/dockerfile:1
# API FastAPI para o deploy (docs/DEPLOY.md). Um worker só: a API guarda estado em memória.
FROM ghcr.io/astral-sh/uv:0.11.28 AS uv

FROM python:3.13.18-slim-bookworm AS deps
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --extra llm --extra infra

FROM python:3.13.18-slim-bookworm
RUN useradd --create-home --uid 10001 app
WORKDIR /app
COPY --from=deps /app/.venv /app/.venv
COPY app ./app
# .cache vira volume nomeado; criado aqui com dono app para o volume herdar a permissão
RUN mkdir .cache && chown app:app .cache
USER app
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
