"""Knowledge base for RAG: a curated list of learning resources that can be searched by meaning.

How it works (retrieval-augmented generation, step 1 = retrieve):
* ``app/data/resources.json`` holds about 50 vetted resources (title, link, provider, level, summary).
* Each resource is turned into an EMBEDDING: a list of numbers produced by Gemini's embedding model.
  Texts with similar meaning get vectors that point in similar directions.
* The student's question is embedded the same way, and the resources are ranked by COSINE SIMILARITY
  (how closely two vectors point the same way, 1.0 = same direction).
* Document vectors are computed once and cached in the system temp folder, so a restart does not
  pay for them again.
* If the embedding service is unavailable, a simple keyword search takes over, so the chatbot still
  works (and tests run offline). The result records which method was used.
"""
from __future__ import annotations

import hashlib
import json
import logging
import math
import re
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from app.config import settings

log = logging.getLogger("aspira.rag")
DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "resources.json"
_COOLDOWN_SECONDS = 120  # after an embedding failure, use keyword search for this long


@dataclass(frozen=True)
class Resource:
    id: str
    title: str
    url: str
    provider: str
    level: str
    tags: str
    careers: str
    summary: str

    @property
    def text(self) -> str:
        """The text that gets embedded: everything that describes what the resource is about."""
        return f"{self.title}. {self.summary} Topics: {self.tags}. Useful for: {self.careers}. Level: {self.level}."


@dataclass(frozen=True)
class Hit:
    resource: Resource
    score: float
    method: str  # "embedding" or "keyword"


def load_resources(path: Path = DATA_FILE) -> list[Resource]:
    raw = json.loads(path.read_text(encoding="utf-8"))["resources"]
    return [Resource(**r) for r in raw]


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na, nb = math.sqrt(sum(x * x for x in a)), math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


_WORD = re.compile(r"[a-z0-9+#.]+")
_STOP = {"the", "a", "an", "and", "or", "to", "of", "for", "in", "on", "is", "are", "i", "me", "my", "how", "what",
         "can", "do", "should", "with", "want", "learn", "best", "good", "where", "which", "about", "from", "start"}


def _tokens(text: str) -> set[str]:
    return {w.strip(".") for w in _WORD.findall(text.lower()) if w not in _STOP and len(w) > 1}


class KnowledgeBase:
    def __init__(self, resources: Optional[list[Resource]] = None) -> None:
        self.resources = resources if resources is not None else load_resources()
        self._vectors: Optional[list[list[float]]] = None
        self._failed_until = 0.0

    # ── embeddings of the stored resources (computed once, cached on disk) ──
    def _cache_path(self) -> Path:
        digest = hashlib.sha256("\n".join(r.text for r in self.resources).encode()).hexdigest()[:16]
        model = re.sub(r"[^a-z0-9]+", "_", settings.gemini_embedding_model.lower())
        return Path(tempfile.gettempdir()) / f"aspira_kb_{model}_{digest}.json"

    def _read_cache(self) -> Optional[list[list[float]]]:
        try:
            vectors = json.loads(self._cache_path().read_text())
            return vectors if len(vectors) == len(self.resources) else None
        except (OSError, ValueError):
            return None

    def _write_cache(self, vectors: list[list[float]]) -> None:
        try:
            self._cache_path().write_text(json.dumps(vectors))
        except OSError:
            pass  # caching is only an optimisation

    async def _document_vectors(self, ai) -> list[list[float]]:
        if self._vectors is None:
            self._vectors = self._read_cache()
        if self._vectors is None:
            self._vectors = await ai.embed_texts([r.text for r in self.resources], task_type="RETRIEVAL_DOCUMENT")
            self._write_cache(self._vectors)
        return self._vectors

    # ── search ──────────────────────────────────────────────────────────────
    async def search(self, query: str, *, ai, top_k: Optional[int] = None,
                     min_score: Optional[float] = None) -> list[Hit]:
        top_k = top_k or settings.rag_top_k
        min_score = settings.rag_min_score if min_score is None else min_score
        if not query.strip():
            return []
        if time.monotonic() >= self._failed_until:
            try:
                docs = await self._document_vectors(ai)
                (qvec,) = await ai.embed_texts([query], task_type="RETRIEVAL_QUERY")
                scored = sorted(((cosine(qvec, v), r) for v, r in zip(docs, self.resources)),
                                key=lambda x: x[0], reverse=True)
                return [Hit(r, round(s, 4), "embedding") for s, r in scored[:top_k] if s >= min_score]
            except Exception as exc:  # embedding service down, unknown model, quota...
                log.warning("embedding search failed (%s); using keyword search for a while", str(exc)[:200])
                self._vectors = None
                self._failed_until = time.monotonic() + _COOLDOWN_SECONDS
        return self.keyword_search(query, top_k=top_k)

    def keyword_search(self, query: str, *, top_k: int) -> list[Hit]:
        """Fallback: share of the question's words found in each resource, tags counted double."""
        q = _tokens(query)
        if not q:
            return []
        scored = []
        for r in self.resources:
            tag_hits = len(q & _tokens(r.tags + " " + r.careers))
            text_hits = len(q & _tokens(r.title + " " + r.summary))
            score = (2 * tag_hits + text_hits) / (2 * len(q))
            if tag_hits:  # a keyword search needs at least one tag match to count as relevant
                scored.append((min(score, 1.0), r))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [Hit(r, round(s, 4), "keyword") for s, r in scored[:top_k]]


_kb: Optional[KnowledgeBase] = None


def get_knowledge_base() -> KnowledgeBase:
    global _kb
    if _kb is None:
        _kb = KnowledgeBase()
    return _kb