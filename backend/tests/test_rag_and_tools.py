"""Tests for the GenAI additions: embeddings + RAG, citation checking, and function calling.

No network and no API key: embeddings come from a tiny deterministic fake (word counts hashed into a
vector), and the Gemini function-calling loop is driven by a scripted fake client.
"""
import asyncio
import os
import sys
import zlib
from types import SimpleNamespace

os.environ.setdefault("SECRET_KEY", "x" * 40)
os.environ.setdefault("GEMINI_API_KEY", "k" * 20)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from google.genai import types

from app.config import settings
from app.services import ai_client, knowledge_base, rag_service
from app.services.ai_client import AIResponseError, GeminiClient
from app.services.chat_service import ChatContext, reply, wants_personal_data
from app.services.chat_tools import DECLARATIONS
from app.services.knowledge_base import KnowledgeBase, cosine, load_resources


def _vec(text: str, dims: int = 64) -> list[float]:
    v = [0.0] * dims
    for w in text.lower().split():
        v[zlib.crc32(w.strip(".,").encode()) % dims] += 1.0
    return v


class FakeEmbedder:
    def __init__(self, fail=False):
        self.fail, self.calls = fail, 0

    async def embed_texts(self, texts, *, task_type="RETRIEVAL_DOCUMENT"):
        self.calls += 1
        if self.fail:
            raise RuntimeError("embedding service down")
        return [_vec(t) for t in texts]


@pytest.fixture(autouse=True)
def _fresh_kb(monkeypatch, tmp_path):
    monkeypatch.setattr(knowledge_base.tempfile, "gettempdir", lambda: str(tmp_path))
    monkeypatch.setattr(knowledge_base, "_kb", None)
    monkeypatch.setattr(settings, "rag_min_score", 0.0)


# ── knowledge base ────────────────────────────────────────────────────────
def test_resources_file_is_complete_and_unique():
    res = load_resources()
    assert len(res) >= 40
    assert len({r.id for r in res}) == len(res)
    assert all(r.url.startswith("https://") and r.title and r.summary for r in res)


def test_cosine_basics():
    assert cosine([1, 0], [1, 0]) == pytest.approx(1.0)
    assert cosine([1, 0], [0, 1]) == pytest.approx(0.0)
    assert cosine([0, 0], [1, 1]) == 0.0


def test_embedding_search_ranks_by_meaning_and_caches_vectors():
    kb, ai = KnowledgeBase(), FakeEmbedder()
    hits = asyncio.run(kb.search("learn sql queries joins database", ai=ai, top_k=3))
    assert hits and hits[0].method == "embedding"
    assert "sql" in (hits[0].resource.tags + hits[0].resource.title).lower()
    calls = ai.calls
    asyncio.run(kb.search("docker containers", ai=ai, top_k=3))
    assert ai.calls == calls + 1  # only the new question is embedded; stored resources are cached
    kb2 = KnowledgeBase()  # a new process reads the disk cache
    asyncio.run(kb2.search("docker containers", ai=ai, top_k=3))
    assert ai.calls == calls + 2


def test_min_score_filters_weak_matches():
    kb = KnowledgeBase()
    assert asyncio.run(kb.search("zzzz qqqq", ai=FakeEmbedder(), top_k=3, min_score=0.9)) == []


def test_falls_back_to_keyword_search_when_embeddings_fail():
    kb, ai = KnowledgeBase(), FakeEmbedder(fail=True)
    hits = asyncio.run(kb.search("I want to learn docker containers", ai=ai, top_k=3))
    assert hits and all(h.method == "keyword" for h in hits)
    assert "docker" in (hits[0].resource.tags).lower()
    calls = ai.calls
    asyncio.run(kb.search("kubernetes", ai=ai, top_k=3))
    assert ai.calls == calls  # cooling down: no repeated slow calls to a broken service


def test_keyword_search_returns_nothing_for_gibberish():
    assert KnowledgeBase().keyword_search("xyzzy plugh", top_k=3) == []


# ── rag_service ───────────────────────────────────────────────────────────
def test_reference_block_numbers_passages():
    hits = asyncio.run(KnowledgeBase().search("sql", ai=FakeEmbedder(), top_k=2))
    block = rag_service.build_reference_block(hits)
    assert "[R1]" in block and "[R2]" in block and block.startswith("<reference_material>")
    assert "no vetted resource" in rag_service.build_reference_block([])


def test_citation_check_drops_invented_ids_and_lists_real_sources():
    hits = asyncio.run(KnowledgeBase().search("sql", ai=FakeEmbedder(), top_k=2))
    avail = rag_service.sources_for(hits)
    text, cited = rag_service.verify_citations("Try this [R1], also this [R7] and again [R1].", avail)
    assert "[R7]" not in text and text.count("[R1]") == 2
    assert [s.id for s in cited] == ["R1"] and cited[0].url.startswith("https://")


def test_rag_can_be_switched_off(monkeypatch):
    monkeypatch.setattr(settings, "rag_enabled", False)
    assert asyncio.run(rag_service.retrieve("sql", "Data Analyst", ai=FakeEmbedder())) == []


# ── grounded chat (RAG end to end, no database) ───────────────────────────
class ChatFake(FakeEmbedder):
    def __init__(self):
        super().__init__()
        self.prompt = ""

    async def generate_text(self, contents, *, system, **kw):
        self.prompt = contents[-1].parts[0].text
        return "Start with SQLBolt [R1] and the official guide [R9]."


def test_chat_reply_is_grounded_and_cites_only_real_sources():
    ai = ChatFake()
    out = asyncio.run(reply("Where can I learn SQL joins?", [], ChatContext(career="Data Analyst"), ai=ai))
    assert "<reference_material>" in ai.prompt and "[R1]" in ai.prompt
    assert "[R9]" not in out.text and "[R1]" in out.text
    assert len(out.sources) == 1 and out.sources[0].id == "R1"


def test_chat_survives_retrieval_failure():
    ai = ChatFake()
    ai.fail = True
    out = asyncio.run(reply("How do I learn SQL joins?", [], ChatContext(career="Data Analyst"), ai=ai))
    assert out.text and out.in_scope


# ── function calling loop in the Gemini client ────────────────────────────
def _fc_response(name=None, args=None, text=None):
    if name:
        call = SimpleNamespace(name=name, args=args or {})
        content = types.Content(role="model", parts=[types.Part(function_call=types.FunctionCall(name=name, args=args or {}))])
        return SimpleNamespace(function_calls=[call], candidates=[SimpleNamespace(content=content, finish_reason="STOP")],
                               prompt_feedback=None, text=None)
    return SimpleNamespace(function_calls=None, candidates=[SimpleNamespace(finish_reason="STOP")],
                           prompt_feedback=None, text=text)


def _client_with(responses):
    client = GeminiClient.__new__(GeminiClient)
    client.model = "m"
    client._sem = asyncio.Semaphore(2)
    client._breaker = ai_client._CircuitBreaker()
    seen = []

    async def generate_content(*, model, contents, config):
        seen.append((len(contents), config.tools))
        return responses.pop(0)

    client._client = SimpleNamespace(aio=SimpleNamespace(models=SimpleNamespace(generate_content=generate_content)))
    return client, seen


def test_model_calls_tool_then_answers_from_the_result():
    client, seen = _client_with([_fc_response("get_readiness_score"), _fc_response(text="You are at 42.")])
    ran = []

    async def execute(name, args):
        ran.append(name)
        return {"score": 42}

    contents = [types.Content(role="user", parts=[types.Part(text="how ready am I?")])]
    out = asyncio.run(client.generate_with_tools(contents, system="s", declarations=DECLARATIONS, execute=execute))
    assert out.text == "You are at 42." and ran == ["get_readiness_score"]
    assert [c.name for c in out.calls] == ["get_readiness_score"]
    assert seen[1][0] == 3  # question + the model's call + our function result


def test_failing_tool_does_not_break_the_chat():
    client, _ = _client_with([_fc_response("get_progress_summary"), _fc_response(text="Sorry, I cannot see that now.")])

    async def execute(name, args):
        raise RuntimeError("db down")

    contents = [types.Content(role="user", parts=[types.Part(text="progress?")])]
    out = asyncio.run(client.generate_with_tools(contents, system="s", declarations=DECLARATIONS, execute=execute))
    assert out.text.startswith("Sorry")


def test_tool_loop_is_capped():
    client, seen = _client_with([_fc_response("get_progress_summary") for _ in range(5)])

    async def execute(name, args):
        return {}

    contents = [types.Content(role="user", parts=[types.Part(text="x")])]
    with pytest.raises(AIResponseError):
        asyncio.run(client.generate_with_tools(contents, system="s", declarations=DECLARATIONS,
                                               execute=execute, max_rounds=2))
    assert seen[-1][1] is None  # the final round is sent without tools to force an answer


def test_personal_questions_are_detected_by_our_own_rule():
    for q in ["How ready am I for jobs?", "what is my progress", "Am I on track?", "do I have overdue tasks",
              "What's next on my roadmap?", "how many tasks are left"]:
        assert wants_personal_data(q), q
    for q in ["Where can I learn SQL joins?", "What does a data analyst do?", "How do I prepare for interviews?"]:
        assert not wants_personal_data(q), q


def test_first_round_is_forced_to_call_a_tool_when_requested():
    seen = []
    client, _ = _client_with([_fc_response("get_readiness_score"), _fc_response(text="Score 7.")])
    orig = client._client.aio.models.generate_content

    async def spy(*, model, contents, config):
        seen.append(getattr(config.tool_config.function_calling_config, "mode", None) if config.tool_config else None)
        return await orig(model=model, contents=contents, config=config)

    client._client.aio.models.generate_content = spy

    async def execute(name, args):
        return {"score": 7}

    contents = [types.Content(role="user", parts=[types.Part(text="how ready am I?")])]
    asyncio.run(client.generate_with_tools(contents, system="s", declarations=DECLARATIONS,
                                           execute=execute, force_tool=True))
    assert str(seen[0]).endswith("ANY") and seen[1] is None  # forced once, then back to automatic