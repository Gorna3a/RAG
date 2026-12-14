# Zero-Auth Client-Side RAG Chatbot

React 19 + TypeScript + Vite. No login. The chat runs entirely in the browser;
an optional Python backend powers the interactive **/tp-rag** lab.

- **Chats** live in `localStorage` (`chatbot_sessions_v1`).
- **RAG vectors** live in IndexedDB via Dexie (`RagKnowledgeDB`): a `chunks` table for the index, a `documents` table for knowledge you add in the app, and a separate `memories` table for past conversations.
- **Embeddings** run in the browser with Transformers.js (`Xenova/all-MiniLM-L6-v2`).
- **LLM** calls go straight from the browser to OpenRouter or Groq (free tiers).

## Run it

```bash
npm install
cp .env.example .env   # optional: bundle a free key (visible to users)
npm run dev
```

Open the app, go to **Settings**, choose a provider and paste a free API key
([OpenRouter](https://openrouter.ai/keys) or [Groq](https://console.groq.com/keys)).

## Your knowledge base

You can add data in two ways.

**In the app:** open **Knowledge** in the sidebar, paste markdown/text or upload a `.md`/`.txt` file, choose a type, and click **Add & index**.

- **Knowledge** documents are chunked and retrieved by similarity.
- **Rules / instructions** documents are chunked with a `[RULE]` prefix and always included in the prompt (up to 12 chunks), even when they don't match the question.
- Documents are stored in IndexedDB in this browser only. Deleting a document rebuilds the index automatically.
- Rebuilding embeds everything again. The new index is swapped in only after all embeddings succeed, so a failed rebuild leaves the previous index usable.
- The embedding model ID is part of the index fingerprint. Changing `MODEL_ID` in `src/services/embedder.ts` automatically re-indexes on the next load.

**Bundled files:** edit the files in `public/rag-data/` and list them in `manifest.json`. Use `## Headings` so chunks break at meaningful boundaries. Files with `"type": "rules"` get a `[RULE]` prefix. On the next page load the app detects the change (SHA-256 of manifest version + file contents + user documents + model ID) and re-indexes automatically. Unchanged content boots instantly from IndexedDB.

## Conversation memory

After each successful reply, the user question and assistant answer are embedded and
saved to the `memories` table. On every new message the app retrieves the top matching
file chunks **and** the most similar past exchanges (from any chat, excluding messages
already in the 8-message prompt window) and injects both into the system prompt.
Rebuilding the knowledge index never touches memories. Deleting a chat deletes its
memories; "Clear all chats" clears them all. Turn the feature off in Settings.

## Interactive TP lab (`/tp-rag`) + Python backend

The stepper lab uses a separate FastAPI service in `rag-backend/`
(LlamaIndex / LangChain / ChromaDB / OpenRouter + local multilingual embeddings).

```bash
# Terminal 1 — backend
cd rag-backend
python -m venv .venv
.venv\Scripts\Activate.ps1          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env              # then set OPENROUTER_API_KEY
.venv\Scripts\python.exe ingest_samples.py   # seed both Chroma collections
uvicorn main:app --host 127.0.0.1 --port 8010

# Terminal 2 — frontend
npm run dev
```

Add `VITE_RAG_API_BASE=http://127.0.0.1:8010` to the root `.env` (the default is
`http://127.0.0.1:8000`). Open `http://localhost:5173/tp-rag`.

> Port 8000 is used by another local project on this machine, so the instructions use
> 8010. Use any free port as long as `VITE_RAG_API_BASE` matches.

See `rag-backend/README.md` for endpoints, tests, and troubleshooting.

## Notes

- The first run downloads the embedding model (~25 MB); the browser caches it afterwards.
- `VITE_*` keys are bundled into client code. Use only a free, rate-limited key you can rotate.
- Free OpenRouter/Groq models and limits change; edit the model ID in Settings if one is retired.
