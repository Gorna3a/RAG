import os
import json
import re
import uuid
from typing import Literal, Optional
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

from config import settings
from chroma_store import get_or_create_collection, reset_collection, get_collection_name
from embeddings import embed_texts, embed_query, get_embedding_dim
from sklearn.decomposition import PCA
import numpy as np

app = FastAPI(title="RAG TP Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.ALLOWED_ORIGIN, "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


ARABIC_RE = re.compile(r"[\u0600-\u06FF]")


def model_chain() -> list[str]:
    """Primary model first, then the configured fallbacks (de-duplicated)."""
    chain = [settings.OPENROUTER_MODEL]
    chain += [m.strip() for m in settings.OPENROUTER_FALLBACK_MODELS.split(",") if m.strip()]
    seen: set[str] = set()
    ordered: list[str] = []
    for model in chain:
        if model not in seen:
            seen.add(model)
            ordered.append(model)
    return ordered


def build_system_prompt(use_rag: bool, question: str) -> str:
    if use_rag:
        prompt = (
            "You answer ONLY from the provided context and cite sources like [1], [2]. "
            "If the context does not contain the answer, say you do not know."
        )
    else:
        prompt = "You are a helpful assistant. Answer from your general knowledge."
    # Explicit language directives beat the vague "same language" wording on weak free models.
    if ARABIC_RE.search(question):
        return prompt + " Answer in Arabic (Modern Standard Arabic)."
    return prompt + " Reply in the same language as the user's question."


def simple_chunk_text(text: str, chunk_size: int = 500, chunk_overlap: int = 100) -> list[dict]:
    chunks = []
    start = 0
    text_len = len(text)
    while start < text_len:
        end = min(start + chunk_size, text_len)
        chunk_text = text[start:end]
        chunks.append({
            "text": chunk_text,
            "start": start,
            "end": end,
        })
        if end >= text_len:
            break
        start = end - chunk_overlap if end - chunk_overlap > start else end
        if start < 0:
            start = 0
        # avoid infinite loop
        if end == text_len:
            break
    return chunks


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/collections/stats")
def collections_stats(framework: Literal["llamaindex", "langchain"] = "llamaindex"):
    col = get_or_create_collection(framework)
    count = col.count()
    return {
        "framework": framework,
        "collection": get_collection_name(framework),
        "chunk_count": count,
        "embedding_dim": get_embedding_dim(),
        "embedding_model": settings.EMBEDDING_MODEL,
    }


@app.post("/reset")
def reset(framework: Literal["llamaindex", "langchain"]):
    reset_collection(framework)
    return {"ok": True, "framework": framework}


@app.post("/ingest")
async def ingest(
    framework: Literal["llamaindex", "langchain"] = "llamaindex",
    chunk_size: int = 500,
    chunk_overlap: int = 100,
    files: list[UploadFile] = File(default=[]),
):
    if chunk_size < 50 or chunk_size > 4000:
        raise HTTPException(status_code=400, detail="chunk_size must be between 50 and 4000")
    if chunk_overlap < 0 or chunk_overlap >= chunk_size:
        raise HTTPException(status_code=400, detail="chunk_overlap must be >=0 and < chunk_size")

    docs = []
    # Load sample docs if no files uploaded
    if not files or len(files) == 0:
        sample_dir = os.path.join(os.path.dirname(__file__), "sample_docs")
        if os.path.isdir(sample_dir):
            for fname in sorted(os.listdir(sample_dir)):
                if fname.endswith(".md") or fname.endswith(".txt"):
                    fpath = os.path.join(sample_dir, fname)
                    try:
                        with open(fpath, "r", encoding="utf-8") as f:
                            docs.append({"name": fname, "content": f.read()})
                    except Exception:
                        continue
    else:
        max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
        for f in files:
            content_bytes = await f.read()
            if len(content_bytes) > max_bytes:
                raise HTTPException(status_code=400, detail=f"File {f.filename} exceeds {settings.MAX_UPLOAD_MB}MB limit")
            try:
                text = content_bytes.decode("utf-8")
            except UnicodeDecodeError:
                text = content_bytes.decode("utf-8", errors="ignore")
            docs.append({"name": f.filename or "uploaded", "content": text})

    if not docs:
        raise HTTPException(status_code=400, detail="No documents to ingest. Upload files or add sample_docs.")

    # Reset collection for clean ingest in this demo
    col = reset_collection(framework)

    all_chunks = []
    ids = []
    metadatas = []
    documents = []

    for doc in docs:
        chunks = simple_chunk_text(doc["content"], chunk_size, chunk_overlap)
        for i, ch in enumerate(chunks):
            cid = str(uuid.uuid4())
            ids.append(cid)
            documents.append(ch["text"])
            metadatas.append({
                "source": doc["name"],
                "chunk_index": i,
                "start": ch["start"],
                "end": ch["end"],
            })
            all_chunks.append({
                "id": cid,
                "text": ch["text"],
                "source": doc["name"],
                "chunk_index": i,
                "start": ch["start"],
                "end": ch["end"],
            })

    if not all_chunks:
        raise HTTPException(status_code=400, detail="No chunks produced.")

    embeddings = embed_texts(documents)
    col.add(ids=ids, documents=documents, metadatas=metadatas, embeddings=embeddings)

    # 2D projection
    proj_2d = []
    if len(embeddings) >= 2:
        try:
            pca = PCA(n_components=2)
            pts = pca.fit_transform(np.array(embeddings))
            for j, pt in enumerate(pts):
                proj_2d.append({"id": ids[j], "x": float(pt[0]), "y": float(pt[1]), "source": metadatas[j]["source"]})
        except Exception:
            proj_2d = [{"id": ids[j], "x": 0.0, "y": 0.0, "source": metadatas[j]["source"]} for j in range(len(ids))]
    else:
        proj_2d = [{"id": ids[0], "x": 0.0, "y": 0.0, "source": metadatas[0]["source"]}] if ids else []

    return {
        "framework": framework,
        "chunk_count": len(all_chunks),
        "chunks": all_chunks,
        "projection_2d": proj_2d,
        "embedding_dim": len(embeddings[0]) if embeddings else get_embedding_dim(),
        "embedding_model": settings.EMBEDDING_MODEL,
        "collection": get_collection_name(framework),
    }


class QueryRequest(BaseModel):
    question: str
    framework: Literal["llamaindex", "langchain"] = "llamaindex"
    top_k: int = 4
    use_rag: bool = True
    search_mode: str = "dense"  # dense | hybrid (hybrid not implemented yet, fallback to dense)
    metadata_filter: Optional[dict] = None


@app.post("/query")
def query(req: QueryRequest):
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="question is required")
    top_k = max(1, min(req.top_k, 10))

    if not settings.OPENROUTER_API_KEY:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY is not set on the server.")

    retrieved = []
    augmented_prompt = ""
    q_emb = None
    if req.use_rag:
        col = get_or_create_collection(req.framework)
        if col.count() == 0:
            raise HTTPException(status_code=400, detail="No documents indexed. Ingest first.")
        q_emb = embed_query(req.question)
        results = col.query(
            query_embeddings=[q_emb],
            n_results=top_k,
            where=req.metadata_filter or None,
            include=["documents", "metadatas", "distances"],
        )
        docs = results.get("documents", [[]])[0]
        metas = results.get("metadatas", [[]])[0]
        dists = results.get("distances", [[]])[0]
        ids = results.get("ids", [[]])[0]
        for rank, (doc, meta, dist, cid) in enumerate(zip(docs, metas, dists, ids), start=1):
            # Chroma cosine distance: smaller is closer; convert to similarity-ish score
            score = float(1.0 - dist) if dist is not None else 0.0
            retrieved.append({
                "rank": rank,
                "id": cid,
                "text": doc,
                "source": meta.get("source", "unknown"),
                "chunk_index": meta.get("chunk_index", 0),
                "score": score,
                "start": meta.get("start", 0),
                "end": meta.get("end", 0),
            })
        context = "\n\n".join([f"[{r['rank']}] (source: {r['source']})\n{r['text']}" for r in retrieved])
        augmented_prompt = (
            "You are a helpful assistant for a RAG learning demo. Answer ONLY from the provided context. "
            "If the answer is not in the context, say \"I don't know based on the provided documents.\" "
            "Cite sources using [1], [2], etc.\n\n"
            f"--- CONTEXT ---\n{context}\n\n--- QUESTION ---\n{req.question}"
        )
    else:
        augmented_prompt = req.question
    if ARABIC_RE.search(req.question) and "Answer in Arabic" not in augmented_prompt:
        # A user-message directive is followed far more reliably by small free models.
        augmented_prompt += "\n\nAnswer in Arabic (Modern Standard Arabic)."

    # Call OpenRouter (non-streaming). Try the primary model, then configured fallbacks.
    from openai import OpenAI
    client = OpenAI(base_url=settings.OPENROUTER_BASE_URL, api_key=settings.OPENROUTER_API_KEY)
    system_prompt = build_system_prompt(req.use_rag, req.question)
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": augmented_prompt},
    ]
    failures: list[str] = []
    answer = ""
    for model in model_chain():
        try:
            resp = client.chat.completions.create(
                model=model,
                messages=messages,
                stream=False,
                temperature=0.2,
            )
            answer = resp.choices[0].message.content or ""
        except Exception as e:
            failures.append(f"{model}: {e}")
            continue
        if answer.strip():
            break
        failures.append(f"{model}: empty response")
    if not answer.strip():
        raise HTTPException(status_code=502, detail="OpenRouter error: " + " | ".join(failures))

    return {
        "question": req.question,
        "use_rag": req.use_rag,
        "framework": req.framework,
        "query_embedding_preview": (q_emb or embed_query(req.question))[:10],
        "retrieved": retrieved,
        "augmented_prompt": augmented_prompt,
        "answer": answer,
    }


@app.post("/query/stream")
def query_stream(req: QueryRequest):
    # For brevity, implement a simple SSE stream by reusing non-stream then yielding; better to stream from OpenAI
    # This is a minimal implementation.
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="question is required")
    if not settings.OPENROUTER_API_KEY:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY is not set on the server.")
    # Build prompt (same as above)
    retrieved = []
    q_emb = None
    if req.use_rag:
        col = get_or_create_collection(req.framework)
        if col.count() == 0:
            raise HTTPException(status_code=400, detail="No documents indexed. Ingest first.")
        q_emb = embed_query(req.question)
        results = col.query(
            query_embeddings=[q_emb],
            n_results=max(1, min(req.top_k, 10)),
            where=req.metadata_filter or None,
            include=["documents", "metadatas", "distances"],
        )
        docs = results.get("documents", [[]])[0]
        metas = results.get("metadatas", [[]])[0]
        dists = results.get("distances", [[]])[0]
        ids = results.get("ids", [[]])[0]
        for rank, (doc, meta, dist, cid) in enumerate(zip(docs, metas, dists, ids), start=1):
            score = float(1.0 - dist) if dist is not None else 0.0
            retrieved.append({"rank": rank, "id": cid, "text": doc, "source": meta.get("source", "unknown"), "score": score})
        context = "\n\n".join([f"[{r['rank']}] (source: {r['source']})\n{r['text']}" for r in retrieved])
        augmented_prompt = (
            "You are a helpful assistant for a RAG learning demo. Answer ONLY from the provided context. "
            "If the answer is not in the context, say \"I don't know based on the provided documents.\" "
            "Cite sources using [1], [2], etc.\n\n"
            f"--- CONTEXT ---\n{context}\n\n--- QUESTION ---\n{req.question}"
        )
    else:
        augmented_prompt = req.question
    if ARABIC_RE.search(req.question) and "Answer in Arabic" not in augmented_prompt:
        # A user-message directive is followed far more reliably by small free models.
        augmented_prompt += "\n\nAnswer in Arabic (Modern Standard Arabic)."

    from openai import OpenAI
    client = OpenAI(base_url=settings.OPENROUTER_BASE_URL, api_key=settings.OPENROUTER_API_KEY)
    system_prompt = build_system_prompt(req.use_rag, req.question)
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": augmented_prompt},
    ]

    def event_gen():
        failures: list[str] = []
        for model in model_chain():
            emitted = False
            try:
                stream = client.chat.completions.create(
                    model=model,
                    messages=messages,
                    stream=True,
                    temperature=0.2,
                )
                for chunk in stream:
                    delta = chunk.choices[0].delta.content if chunk.choices else None
                    if delta:
                        emitted = True
                        # JSON keeps newlines inside the token from breaking SSE framing.
                        yield f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n"
            except Exception as e:
                if emitted:
                    yield f"data: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"
                    return
                failures.append(f"{model}: {e}")
                continue
            if emitted:
                yield f"data: {json.dumps({'done': True})}\n\n"
                return
            failures.append(f"{model}: empty response")
        yield f"data: {json.dumps({'error': 'All models failed: ' + ' | '.join(failures)}, ensure_ascii=False)}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream")
