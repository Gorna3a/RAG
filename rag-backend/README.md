# RAG TP Backend (FastAPI)

Separate service for the `/tp-rag` lab: ChromaDB + local multilingual embeddings +
OpenRouter generation, with both LlamaIndex and LangChain collections.

## Setup (under 10 steps)

1. `cd rag-backend`
2. Create a venv: `python -m venv .venv`
   - Windows: `.venv\Scripts\Activate.ps1`
   - macOS/Linux: `source .venv/bin/activate`
3. `pip install -r requirements.txt`
4. `copy .env.example .env` (Windows) or `cp .env.example .env`
5. Set `OPENROUTER_API_KEY` in `.env`. The key stays on the server; never ship it to the frontend.
6. Optional: change `EMBEDDING_MODEL` or `OPENROUTER_MODEL` in `.env`.
7. Seed sample docs into both collections:
   `.venv\Scripts\python.exe ingest_samples.py`
   (or `POST /ingest` from the UI; with no files it loads `sample_docs/`)
8. Run: `.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8010`
9. Check http://127.0.0.1:8010/health and http://127.0.0.1:8010/docs
10. In the frontend root `.env`, set `VITE_RAG_API_BASE=http://127.0.0.1:8010`, then restart Vite.

> Port 8000 is used by another local project on this machine. 8010 is only a
> convention here — use any free port and keep both `.env` files in sync.

## Endpoints

- `GET /health`
- `GET /collections/stats?framework=llamaindex|langchain`
- `POST /reset?framework=llamaindex|langchain`
- `POST /ingest` — multipart: `framework`, `chunk_size`, `chunk_overlap`, optional `files[]`.
  With no files it loads `sample_docs/` (English + Arabic).
- `POST /query` — JSON: `question`, `framework`, `top_k`, `use_rag`, optional
  `search_mode` (currently dense only), optional `metadata_filter` (`where` syntax).
- `POST /query/stream` — same body, SSE. Each event is
  `data: {"delta": "..."}` and ends with `data: {"done": true}` (or `{"error": "..."}`).

## Tests

```powershell
.venv\Scripts\python.exe -m pytest test_basic.py -v
```

The tests ingest a bundled sample file into a temporary Chroma directory (deleted on
exit) and use a fake LLM, so they need no OpenRouter key and never touch your
`./chroma_db` data. The embedding model is cached after the first run.

> If the lab shows a collection with fewer chunks than expected, it may have been
> reset by an older version of the tests. Run `ingest_samples.py` to restore the samples.

## Architecture (Mermaid)

```mermaid
flowchart LR
  A[Frontend /tp-rag] -->|HTTP + SSE| B[FastAPI /rag-backend]
  B --> C[Chunking + sentence-transformers]
  C --> D[(ChromaDB ./chroma_db)]
  B -->|top-k chunks| D
  B -->|prompt + context| E[OpenRouter]
  E --> B --> A
```

## Change model / embeddings

- **LLM (OpenRouter):** set `OPENROUTER_MODEL` in `.env`. The default is the free
  `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` model, which follows the Arabic/English
  language instruction reliably. `OPENROUTER_FALLBACK_MODELS` (comma-separated) is tried
  when the primary is rate-limited or returns an empty answer. Free slugs change often — if
  you see a 404 from OpenRouter, pick another slug from https://openrouter.ai/models?max_price=0.
- **Embeddings:** set `EMBEDDING_MODEL` (default `BAAI/bge-m3`, 1024-dim, multilingual).
  Smaller alternative: `intfloat/multilingual-e5-base`. Re-ingest after changing it.

## Troubleshooting

- **`OPENROUTER_API_KEY is not set`** — set it in `rag-backend/.env` and restart uvicorn.
- **404 model unavailable** — the free slug was retired; change `OPENROUTER_MODEL`.
- **Empty collection** — run `ingest_samples.py` or `POST /ingest` first.
- **CORS errors** — set `ALLOWED_ORIGIN` to the exact frontend origin
  (default `http://localhost:5173`; `127.0.0.1:5173` is also allowed in `main.py`).
- **Port already in use** — pick another port (`--port 8011`) and update
  `VITE_RAG_API_BASE`; restart Vite so it reloads `.env`.
- **Slow first request** — the embedding model (~2.3 GB for bge-m3) downloads once;
  it is cached in `%USERPROFILE%\.cache\huggingface`.
- **`uvicorn --reload` restarts mid-ingest** — avoid editing `.py` files while the
  first model download/ingest is running; run without `--reload` for demos.
