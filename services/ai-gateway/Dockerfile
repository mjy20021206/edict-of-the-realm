FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    RAG_PERSIST_DIRECTORY=/data/rag

WORKDIR /app
RUN useradd --create-home --uid 10001 appuser
COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir .
RUN chown -R appuser:appuser /app
RUN mkdir -p /data/rag && chown -R appuser:appuser /data

USER appuser
EXPOSE 8790
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8790"]
