"""Smoke tests for /ingest and /query using the bundled sample docs.

Run from rag-backend/:
    .venv\\Scripts\\python.exe -m pytest test_basic.py -v

The embedding model (BAAI/bge-m3) is cached after the first run. The LLM call is
faked, so these tests never need an OpenRouter key or network access.
"""
import atexit
import os
import shutil
import sys
import tempfile
from pathlib import Path

import openai
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(__file__))

# Tests reset/ingest collections, so keep them away from the real ./chroma_db.
_TEST_CHROMA_DIR = tempfile.mkdtemp(prefix="rag_tp_test_chroma_")
os.environ["CHROMA_DIR"] = _TEST_CHROMA_DIR
atexit.register(shutil.rmtree, _TEST_CHROMA_DIR, ignore_errors=True)

from config import settings  # noqa: E402
from main import app  # noqa: E402

SAMPLE_DOC = Path(__file__).parent / "sample_docs" / "rag_overview_en.md"


class _FakeMessage:
    content = "RAG retrieves relevant context before generating an answer [1]."


class _FakeChoice:
    message = _FakeMessage()


class _FakeResponse:
    choices = [_FakeChoice()]


class _FakeCompletions:
    def create(self, **kwargs):
        return _FakeResponse()


class _FakeChat:
    completions = _FakeCompletions()


class _FakeOpenAI:
    def __init__(self, *args, **kwargs):
        self.chat = _FakeChat()


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def _ingest_sample(client: TestClient):
    with SAMPLE_DOC.open("rb") as fh:
        return client.post(
            "/ingest",
            data={"framework": "llamaindex", "chunk_size": "400", "chunk_overlap": "50"},
            files={"files": (SAMPLE_DOC.name, fh, "text/markdown")},
        )


def test_health(client: TestClient):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json().get("status") == "ok"


def test_ingest_returns_chunks(client: TestClient):
    response = _ingest_sample(client)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["chunk_count"] > 0
    assert len(data["chunks"]) == data["chunk_count"]
    assert len(data["projection_2d"]) == data["chunk_count"]
    assert data["embedding_dim"] > 0


def test_query_returns_prompt_and_sources(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(openai, "OpenAI", _FakeOpenAI)

    response = client.post(
        "/query",
        json={
            "question": "What is RAG?",
            "framework": "llamaindex",
            "top_k": 2,
            "use_rag": True,
            "search_mode": "dense",
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["retrieved"], "expected at least one retrieved chunk"
    assert "--- CONTEXT ---" in data["augmented_prompt"]
    assert data["answer"].startswith("RAG retrieves")
    assert len(data["query_embedding_preview"]) == 10
