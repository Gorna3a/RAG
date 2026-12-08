# RAG TP Backend (FastAPI)

## Setup (under 10 steps)
1. `cd rag-backend`
2. Create venv: `python -m venv .venv` (Windows: `.venv\Scripts\activate`, macOS/Linux: `source .venv/bin/activate`)
3. `pip install -r requirements.txt`
4. Copy env: `copy .env.example .env` (Windows) or `cp .env.example .env`
5. Edit `.env`: set `OPENROUTER_API_KEY=...` (required for `/query`, `/query/stream`). Optionally set `EMBEDDING_MODEL`, `OPENROUTER_MODEL`.
6. (Optional) Put docs in `sample_docs/` (already included).
7. Run: `uvicorn main:app --reload --host 127.0.0.1 --port 8000`
8. Health: open http://127.0.0.1:8000/health
9. API docs: http://127.0.0.1:8000/docs
10. Ingest via UI or `POST /ingest` with `framework=llamaindex` and no files to load `sample_docs/`.

## Endpoints
- `GET /health`
- `GET /collections/stats?framework=llamaindex|langchain`
- `POST /reset?framework=...`
- `POST /ingest` (multipart: `framework`, `chunk_size`, `chunk_overlap`, optional `files[]`) — if no files, loads `sample_docs/`
- `POST /query` (JSON)
- `POST /query/stream` (JSON, SSE)

## Architecture (Mermaid)
```mermaid
flowchart LR
  A[Frontend /tp-rag] -->|HTTP| B[FastAPI /rag-backend]
  B --> C[Chunking + Embeddings sentence-transformers]
  C --> D[ChromaDB persistent ./chroma_db]
  B -->|retrieve| D
  B -->|prompt + context| E[OpenRouter OpenAI-compatible]
  E --> B --> A
```

## Change model / embeddings
- **LLM (OpenRouter):** set `OPENROUTER_MODEL` in `.env` (and ensure API key set). UI can later offer an allowlist.
- **Embeddings:** set `EMBEDDING_MODEL` in `.env` (default `BAAI/bge-m3`). Uses `sentence-transformers`; first run downloads the model. Changing it means re-ingesting.

## Troubleshooting
- `OPENROUTER_API_KEY is not set`: add it to `.env` and restart uvicorn.
- Empty collection: call `/ingest` first (or use the TP UI).
- CORS errors: set `ALLOWED_ORIGIN` in `.env` to your frontend origin (e.g. `http://localhost:5173`).
- Slow first request: embedding model download on first use.
