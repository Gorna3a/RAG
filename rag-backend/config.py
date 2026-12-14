import os
from dotenv import load_dotenv

load_dotenv()

class Settings:
    ALLOWED_ORIGIN: str = os.getenv("ALLOWED_ORIGIN", "http://localhost:5173")
    HOST: str = os.getenv("HOST", "127.0.0.1")
    PORT: int = int(os.getenv("PORT", "8000"))

    OPENROUTER_API_KEY: str = os.getenv("OPENROUTER_API_KEY", "")
    OPENROUTER_BASE_URL: str = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
    OPENROUTER_MODEL: str = os.getenv(
        "OPENROUTER_MODEL", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
    )
    # Comma-separated models tried in order when the primary is rate-limited or empty.
    OPENROUTER_FALLBACK_MODELS: str = os.getenv("OPENROUTER_FALLBACK_MODELS", "openrouter/free")
    OPENROUTER_SITE_URL: str = os.getenv("OPENROUTER_SITE_URL", "http://localhost:5173")
    OPENROUTER_APP_NAME: str = os.getenv("OPENROUTER_APP_NAME", "RAG-TP")

    EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "BAAI/bge-m3")

    CHROMA_DIR: str = os.getenv("CHROMA_DIR", "./chroma_db")
    CHROMA_COLLECTION_LLAMA: str = os.getenv("CHROMA_COLLECTION_LLAMA", "tp_llamaindex")
    CHROMA_COLLECTION_LANGCHAIN: str = os.getenv("CHROMA_COLLECTION_LANGCHAIN", "tp_langchain")

    MAX_UPLOAD_MB: int = int(os.getenv("MAX_UPLOAD_MB", "10"))


settings = Settings()
