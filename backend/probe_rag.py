"""Live check of the new GenAI features with your real key. Run from backend/:  python3 probe_rag.py"""
import asyncio

from app.services.ai_client import get_ai_client
from app.services.knowledge_base import KnowledgeBase


async def main():
    ai = get_ai_client()
    kb = KnowledgeBase()
    for q in ["How do I learn SQL joins?", "where do I start with docker", "prepare for behavioural interviews",
              "tell me a joke about cats"]:
        hits = await kb.search(q, ai=ai, top_k=3, min_score=0.0)
        print(f"\nQ: {q}")
        for h in hits:
            print(f"  {h.score:.3f} {h.method:9} {h.resource.title}")


asyncio.run(main())