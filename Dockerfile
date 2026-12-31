FROM node:24-bookworm-slim AS studio
WORKDIR /studio
COPY web/ ./
RUN npm ci --no-audit --no-fund && npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_PYTHON_DOWNLOADS=never \
    TWINSPACE_DATA=/data TWINSPACE_MODELS=/opt/twinspace/models \
    PATH="/app/.venv/bin:$PATH"
COPY pyproject.toml uv.lock ./
COPY server/ ./server/
COPY --from=studio /studio/dist/ ./web/dist/
# Keep the interpreter, verified weights, server and static assets read-only
# to the runtime account. Only the data volume and scratch directories need writes.
RUN pip install --no-cache-dir uv==0.13.9 && \
    uv sync --locked --no-dev --no-install-project --no-cache && \
    .venv/bin/python -m server.reconstruction.depth && \
    useradd --uid 10001 --create-home --shell /usr/sbin/nologin twinspace && \
    install -d -m 0700 -o twinspace -g twinspace /data && \
    chmod -R a+rX server web /opt/twinspace/models

ENV TWINSPACE_OFFLINE=1
USER twinspace
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3000/api/health',timeout=3)"]
CMD ["python", "-m", "uvicorn", "server.main:app", "--host", "0.0.0.0", "--port", "3000"]
