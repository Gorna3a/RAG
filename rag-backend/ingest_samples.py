"""Ingest the bundled sample documents into ChromaDB.

Usage (from rag-backend/):
    .venv\Scripts\python.exe ingest_samples.py
    .venv\Scripts\python.exe ingest_samples.py --framework langchain --chunk-size 400 --chunk-overlap 50

The embedding model is downloaded on first run and shared by both pipelines.
"""
import argparse
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(__file__))

from chroma_store import get_collection_name, reset_collection  # noqa: E402
from config import settings  # noqa: E402
from embeddings import embed_texts  # noqa: E402
from main import simple_chunk_text  # noqa: E402


def load_sample_docs(directory: str) -> list[dict]:
    docs = []
    for name in sorted(os.listdir(directory)):
        if not name.endswith((".md", ".txt")):
            continue
        path = os.path.join(directory, name)
        with open(path, "r", encoding="utf-8") as fh:
            docs.append({"name": name, "content": fh.read()})
    return docs


def ingest(framework: str, docs: list[dict], chunk_size: int, chunk_overlap: int) -> int:
    collection = reset_collection(framework)
    ids: list[str] = []
    documents: list[str] = []
    metadatas: list[dict] = []

    for doc in docs:
        for index, chunk in enumerate(simple_chunk_text(doc["content"], chunk_size, chunk_overlap)):
            ids.append(str(uuid.uuid4()))
            documents.append(chunk["text"])
            metadatas.append({
                "source": doc["name"],
                "chunk_index": index,
                "start": chunk["start"],
                "end": chunk["end"],
            })

    if not ids:
        return 0

    embeddings = embed_texts(documents)
    collection.add(ids=ids, documents=documents, metadatas=metadatas, embeddings=embeddings)
    print(f"  {framework}: {len(ids)} chunks -> {get_collection_name(framework)}")
    return len(ids)


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest sample docs into ChromaDB collections")
    parser.add_argument("--framework", choices=["llamaindex", "langchain", "both"], default="both")
    parser.add_argument("--chunk-size", type=int, default=500)
    parser.add_argument("--chunk-overlap", type=int, default=100)
    parser.add_argument("--dir", default=os.path.join(os.path.dirname(__file__), "sample_docs"))
    args = parser.parse_args()

    if args.chunk_overlap >= args.chunk_size:
        parser.error("--chunk-overlap must be smaller than --chunk-size")

    docs = load_sample_docs(args.dir)
    if not docs:
        parser.error(f"No .md or .txt files found in {args.dir}")

    frameworks = ["llamaindex", "langchain"] if args.framework == "both" else [args.framework]
    print(f"Embedding model: {settings.EMBEDDING_MODEL}")
    print(f"Documents: {len(docs)} | chunk_size={args.chunk_size} | overlap={args.chunk_overlap}")
    for framework in frameworks:
        ingest(framework, docs, args.chunk_size, args.chunk_overlap)
    print("Done.")


if __name__ == "__main__":
    main()
