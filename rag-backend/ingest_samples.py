"""Ingest sample documents into the default collection (llamaindex)."""
import os
import sys

# Allow running from rag-backend dir
sys.path.insert(0, os.path.dirname(__file__))

from main import ingest  # noqa
import asyncio

if __name__ == "__main__":
    async def run():
        class DummyUpload:
            pass
        # Use the ingest function logic by calling with no files -> loads sample_docs
        from main import app  # not needed
        # Simpler: call the endpoint logic by invoking ingest directly
        pass

    print("Run the server (uvicorn main:app) and POST to /ingest with framework=llamaindex and no files, or use the UI.")
    print("Sample docs are in ./sample_docs and are auto-loaded when no files are uploaded.")
