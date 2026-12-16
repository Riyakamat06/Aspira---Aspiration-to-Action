"""Career-only chatbot (feature 3) on top of Gemini.

Defence in depth: (1) scope_guard blocks injection/spam before any AI call,
(2) the system prompt makes the model emit ``[[OFF_TOPIC]]`` for out-of-scope
requests, (3) responses get responsible-AI notices. History is trimmed to a
character budget so long chats stay fast and cheap. Both a one-shot ``reply``
and a streaming ``stream_reply`` are provided.

GenAI additions: (4) RAG - vetted resources are retrieved by embedding similarity and shown to the model,
which must cite them; citations are verified afterwards (rag_service.py). (5) Tool use - when a ToolBox is
supplied, the model may call functions that read the learner's real progress and readiness (chat_tools.py).
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import Any, AsyncIterator, Literal, Optional, Sequence

from google.genai import types
from pydantic import BaseModel

from app.config import settings
from app.prompts.chat_prompts import CHAT_SYSTEM, build_context_block
from app.services import disclaimer_service as disclaimers
from app.services import rag_service
from app.services.ai_client import GeminiClient, get_ai_client
from app.services.chat_tools import DECLARATIONS
from app.services.rag_service import Source
from app.services.scope_guard import (
    OFF_TOPIC_SENTINEL, check_user_text, split_off_topic, wrap_user_input)


log = logging.getLogger("aspira.chat")


@dataclass
class ChatContext:
    career: str
    level: str = "beginner"
    roadmap_title: Optional[str] = None
    upcoming_tasks: list[str] = field(default_factory=list)
    completed_count: int = 0
    total_count: int = 0
    tools: Optional[Any] = None  # a chat_tools.ToolBox; None = no function calling


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str


class ChatReply(BaseModel):
    text: str
    in_scope: bool = True
    blocked: bool = False
    notices: list[str] = []
    sources: list[Source] = []     # resources the answer really cites (RAG)
    tools_used: list[str] = []     # names of the functions the model called


def _trim_history(history: Sequence[ChatTurn]) -> list[ChatTurn]:
    kept: list[ChatTurn] = []
    budget = settings.chat_history_char_budget
    for turn in reversed(history):  # newest first
        cost = len(turn.text)
        if cost > budget and kept:
            break
        kept.append(turn)
        budget -= cost
        if budget <= 0:
            break
    kept.reverse()
    while kept and kept[0].role != "user":  # Gemini expects a user-first conversation
        kept.pop(0)
    return kept


def build_contents(message: str, history: Sequence[ChatTurn], ctx: ChatContext,
                   reference_block: str = "") -> list[types.Content]:
    contents: list[types.Content] = []
    for t in _trim_history(history):
        contents.append(types.Content(role="user" if t.role == "user" else "model",
                                      parts=[types.Part(text=wrap_user_input(t.text) if t.role == "user" else t.text)]))
    block = build_context_block(
        career=ctx.career, level=ctx.level, roadmap_title=ctx.roadmap_title,
        upcoming_tasks=ctx.upcoming_tasks, completed_count=ctx.completed_count, total_count=ctx.total_count)
    extra = f"{reference_block}\n\n" if reference_block else ""
    contents.append(types.Content(role="user", parts=[types.Part(text=f"{block}\n\n{extra}{wrap_user_input(message)}")]))
    return contents


def _refusal(message: str | None = None) -> ChatReply:
    return ChatReply(text=message or disclaimers.refusal(), in_scope=False, blocked=True)


async def _retrieve(message: str, ctx: ChatContext, ai) -> list:
    """RAG step 1. Any failure just means 'no resources': the chat must never break because of retrieval."""
    try:
        return await rag_service.retrieve(message, ctx.career, ai=ai)
    except Exception as exc:
        log.warning("retrieval failed: %s", str(exc)[:200])
        return []


_PERSONAL = re.compile(
    r"\b(am i ready|how ready|readiness|ready score|my (progress|score|tasks?|roadmap|status|deadlines?)|"
    r"how (far|am i doing)|on track|behind|overdue|what('s| is) next|tasks? (left|remaining|pending)|"
    r"how many tasks)\b", re.IGNORECASE)


def wants_personal_data(message: str) -> bool:
    """Our own rule (no AI): is this question about the learner's own progress? If so a tool call is mandatory."""
    return bool(_PERSONAL.search(message))


async def _generate(contents, ctx: ChatContext, ai, message: str = "") -> tuple[str, list[str]]:
    """One model answer; with a ToolBox the model may first call functions. Returns (raw text, tools used)."""
    if ctx.tools is not None and settings.tool_use_enabled:
        run = await ai.generate_with_tools(contents, system=CHAT_SYSTEM, declarations=DECLARATIONS,
                                           execute=ctx.tools.execute, temperature=0.5,
                                           max_tokens=settings.gemini_chat_max_output_tokens,
                                           force_tool=wants_personal_data(message))
        return run.text, [c.name for c in run.calls]
    raw = await ai.generate_text(contents, system=CHAT_SYSTEM, temperature=0.5,
                                 max_tokens=settings.gemini_chat_max_output_tokens)
    return raw, []


async def reply(message: str, history: Sequence[ChatTurn], ctx: ChatContext, *,
                ai: Optional[GeminiClient] = None) -> ChatReply:
    guard = check_user_text(message, max_chars=settings.chat_message_max_chars)
    if not guard.allowed:
        return _refusal(guard.message)
    ai = ai or get_ai_client()
    hits = await _retrieve(guard.text, ctx, ai)
    contents = build_contents(guard.text, history, ctx, rag_service.build_reference_block(hits))
    raw, tools_used = await _generate(contents, ctx, ai, guard.text)
    off, text = split_off_topic(raw)
    if off:
        return ChatReply(text=text or disclaimers.refusal(), in_scope=False)
    text, sources = rag_service.verify_citations(text, rag_service.sources_for(hits))
    text, notices = disclaimers.apply_disclaimers(text)
    return ChatReply(text=text, notices=notices, sources=sources, tools_used=tools_used)


class StreamEvent(BaseModel):
    kind: Literal["delta", "done", "refused"]
    text: str = ""
    notices: list[str] = []
    sources: list[Source] = []
    tools_used: list[str] = []


def _pieces(text: str, size: int = 40):
    """Cut an already-written answer into small word-aligned chunks so the UI can still type it out."""
    for m in re.finditer(r"\S+\s*", text):
        yield m.group(0)


async def stream_reply(message: str, history: Sequence[ChatTurn], ctx: ChatContext, *,
                       ai: Optional[GeminiClient] = None) -> AsyncIterator[StreamEvent]:
    """Yield ``delta`` events, then one ``done`` (with notices and sources) or a single ``refused``.

    Without tools the answer is streamed token by token. With tools the model first has to finish its
    function calls, so the finished answer is then sent in small chunks.
    """
    guard = check_user_text(message, max_chars=settings.chat_message_max_chars)
    if not guard.allowed:
        yield StreamEvent(kind="refused", text=guard.message)
        return
    ai = ai or get_ai_client()
    hits = await _retrieve(guard.text, ctx, ai)
    available = rag_service.sources_for(hits)
    contents = build_contents(guard.text, history, ctx, rag_service.build_reference_block(hits))

    if ctx.tools is not None and settings.tool_use_enabled:
        raw, tools_used = await _generate(contents, ctx, ai, guard.text)
        off, text = split_off_topic(raw)
        if off:
            yield StreamEvent(kind="refused", text=text or disclaimers.refusal())
            return
        text, sources = rag_service.verify_citations(text, available)
        for piece in _pieces(text):
            yield StreamEvent(kind="delta", text=piece)
        _, notices = disclaimers.apply_disclaimers(text)
        yield StreamEvent(kind="done", notices=notices, sources=sources, tools_used=tools_used)
        return

    stream = ai.stream_text(contents, system=CHAT_SYSTEM,
                            temperature=0.5, max_tokens=settings.gemini_chat_max_output_tokens)
    mode, buf, parts = "probe", "", []
    async for chunk in stream:
        if mode == "stream":
            parts.append(chunk)
            yield StreamEvent(kind="delta", text=chunk)
            continue
        buf += chunk
        if mode == "off":
            continue
        probe = buf.lstrip()
        if len(probe) < len(OFF_TOPIC_SENTINEL) and OFF_TOPIC_SENTINEL.startswith(probe):
            continue  # might still become the sentinel; keep buffering
        if probe.startswith(OFF_TOPIC_SENTINEL):
            mode, buf = "off", probe  # collect the short refusal silently
            continue
        mode = "stream"
        parts.append(buf)
        yield StreamEvent(kind="delta", text=buf)
    if mode == "off" or (mode == "probe" and split_off_topic(buf)[0]):
        yield StreamEvent(kind="refused", text=split_off_topic(buf)[1] or disclaimers.refusal())
        return
    if mode == "probe" and buf:
        parts.append(buf)
        yield StreamEvent(kind="delta", text=buf)
    full = "".join(parts)
    _, sources = rag_service.verify_citations(full, available)  # text already sent; only real sources are listed
    _, notices = disclaimers.apply_disclaimers(full)
    yield StreamEvent(kind="done", notices=notices, sources=sources)