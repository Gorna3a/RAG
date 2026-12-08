import chromadb
from config import settings

_client = None

def get_chroma_client():
    global _client
    if _client is None:
        _client = chromadb.PersistentClient(path=settings.CHROMA_DIR)
    return _client

def get_collection_name(framework: str) -> str:
    if framework == "llamaindex":
        return settings.CHROMA_COLLECTION_LLAMA
    if framework == "langchain":
        return settings.CHROMA_COLLECTION_LANGCHAIN
    raise ValueError("framework must be 'llamaindex' or 'langchain'")

def get_or_create_collection(framework: str):
    client = get_chroma_client()
    name = get_collection_name(framework)
    return client.get_or_create_collection(name=name, metadata={"hnsw:space": "cosine"})

def reset_collection(framework: str):
    client = get_chroma_client()
    name = get_collection_name(framework)
    try:
        client.delete_collection(name)
    except Exception:
        pass
    return client.get_or_create_collection(name=name, metadata={"hnsw:space": "cosine"})
