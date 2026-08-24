# Edict AI Gateway

Python FastAPI service for server-side model access. It is intentionally a **derived-data service**: it never reads or writes the game's authoritative save state.

## Run locally

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev]"
$env:SILICONFLOW_API_KEY = "..."
uvicorn app.main:app --host 127.0.0.1 --port 8790
```

Then open `http://127.0.0.1:8790/health` or run:

```powershell
pytest
```

From the repository root, `npm run test:gateway` automatically uses this local `.venv`. CI installs the same dependencies in an isolated environment.

## Endpoints

- `GET /health`: configuration-safe status. Never returns keys.
- `POST /v1/embeddings`: OpenAI-compatible embedding proxy with input limits.
- `POST /v1/agent/generate`: non-streaming chat completion proxy with trace metadata.
- `POST /v1/rag/index`, `POST /v1/rag/query`, `DELETE /v1/rag/documents`: derived Chroma RAG lifecycle.

## Bootstrap the RAG index

From the repository root:

```powershell
npm run rag:export
npm run rag:bootstrap:offline
```

The offline command exists for a reproducible local demo. It uses deterministic hash vectors, so use the default `python -m app.rag_admin --corpus data/bootstrap-corpus.json --reset` with `SILICONFLOW_API_KEY` for real semantic embeddings. Read the [RAG data contract](../../docs/engineering/RAG_DATA_CONTRACT.md) before indexing player-derived memory.

Keys belong only in environment variables or a deployment secret manager. Do not add `.env` files to Git.

For Docker Compose, persistent Chroma storage and the difference between a local/demo guard and distributed production controls, see [AI Gateway deployment](../../docs/deployment/ai-gateway.md).
