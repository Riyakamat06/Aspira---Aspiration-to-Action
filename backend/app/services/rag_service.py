"""RAG for the chatbot: retrieve vetted resources, show them to the model, check its citations.

Retrieval-augmented generation in three steps:
1. RETRIEVE  - ``retrieve`` finds the resources most similar in meaning to the question (knowledge_base.py).
2. AUGMENT   - ``build_reference_block`` puts them into the prompt as numbered passages R1, R2, ...
3. GENERATE  - the model answers using only those passages for resource recommendations and cites them [R1].

After generation ``verify_citations`` removes any citation the model made up (an id that was never
shown to it) and returns the real sources, so the app never shows a link that is not in our knowledge base.
"""
from __future__ import annotations

import re
from typing import Sequence

from pydantic import BaseModel

from app.config import settings
from app.services.knowledge_base import Hit, get_knowledge_base


class Source(BaseModel):
    id: str          # "R1", "R2", ... as shown to the model in this reply
    title: str
    url: str
    provider: str
    score: float = 0.0
    method: str = "embedding"


async def retrieve(message: str, career: str, *, ai) -> list[Hit]:
    """Find resources for this question. The career is added so 'where do I start?' still finds good matches."""
    if not settings.rag_enabled:
        return []
    career = career if career and career != "not specified yet" else ""
    return await get_knowledge_base().search(f"{message}\nCareer goal: {career}".strip(), ai=ai)


def build_reference_block(hits: Sequence[Hit]) -> str:
    if not hits:
        return "<reference_material>\n(no vetted resource matched this question)\n</reference_material>"
    lines = []
    for i, h in enumerate(hits, 1):
        r = h.resource
        lines.append(f"[R{i}] {r.title} ({r.provider}, {r.level}) - {r.summary}")
    return "<reference_material>\n" + "\n".join(lines) + "\n</reference_material>"


def sources_for(hits: Sequence[Hit]) -> dict[str, Source]:
    return {f"R{i}": Source(id=f"R{i}", title=h.resource.title, url=h.resource.url,
                            provider=h.resource.provider, score=h.score, method=h.method)
            for i, h in enumerate(hits, 1)}


_CITE = re.compile(r"\s?\[R(\d+)\]")


def verify_citations(text: str, available: dict[str, Source]) -> tuple[str, list[Source]]:
    """Keep citations that point at passages we really showed; delete the rest. Returns (clean text, sources cited)."""
    cited: list[Source] = []

    def _fix(m: re.Match) -> str:
        key = f"R{m.group(1)}"
        if key in available:
            if available[key] not in cited:
                cited.append(available[key])
            return m.group(0)
        return ""  # an invented reference: remove it

    return _CITE.sub(_fix, text), cited