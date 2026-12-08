from sentence_transformers import SentenceTransformer
from config import settings

_model = None

def get_embedding_model() -> SentenceTransformer:
    global _model
    if _model is None:
        _model = SentenceTransformer(settings.EMBEDDING_MODEL)
    return _model

def embed_texts(texts: list[str]) -> list[list[float]]:
    model = get_embedding_model()
    embs = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    return [e.tolist() for e in embs]

def embed_query(text: str) -> list[float]:
    model = get_embedding_model()
    emb = model.encode([text], normalize_embeddings=True, show_progress_bar=False)
    return emb[0].tolist()

def get_embedding_dim() -> int:
    model = get_embedding_model()
    return model.get_sentence_embedding_dimension()
