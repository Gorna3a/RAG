"""Small smoke test for ingest/query using sample docs.
Run: cd rag-backend && pip install pytest httpx && pytest test_basic.py -v
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from fastapi.testclient import TestClient
from main import app


def test_health():
    client = TestClient(app)
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json().get("status") == "ok"


def test_ingest_sample_docs():
    client = TestClient(app)
    # ingest with no files -> loads sample_docs
    r = client.post("/ingest?framework=llamaindex&chunk_size=400&chunk_overlap=50")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["chunk_count"] > 0
    assert len(data["chunks"]) == data["chunk_count"]
    assert "projection_2d" in data


def test_query_without_rag(monkeypatch):
    # Avoid real OpenRouter call in CI by monkeypatching; this is a structural test placeholder.
    # For a real test, set OPENROUTER_API_KEY and run manually.
    pass
