"""Tests for the smoothness upgrade: re-planning algorithm, request ids / error replies, BM25 search.

Everything here runs offline: no database, no network, no API key.
"""
import os
import sys
from datetime import date

os.environ.setdefault("SECRET_KEY", "x" * 40)
os.environ.setdefault("GEMINI_API_KEY", "k" * 20)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import observability
from app.services.knowledge_base import KnowledgeBase
from app.services.replan_service import OpenTask, build_plan, pace_per_week

TODAY = date(2026, 12, 16)  # a Wednesday; its week starts Monday 14 Dec


def d(day: int, month: int = 12) -> date:
    return date(2026, month, day)


# ── re-planning ───────────────────────────────────────────────────────────
def test_pace_uses_average_or_busiest_week():
    assert pace_per_week([]) == 1
    assert pace_per_week([d(1), d(2), d(8), d(9)]) == 2           # 2 tasks in each of 2 weeks
    assert pace_per_week([d(1), d(1), d(1), d(2), d(9)]) == 4      # busiest week has 4


def test_overdue_tasks_restart_from_today_without_overfilling_a_week():
    tasks = [OpenTask(1, "a", d(1)), OpenTask(2, "b", d(2)), OpenTask(3, "c", d(3)), OpenTask(4, "d", d(30))]
    moves = build_plan(tasks, today=TODAY, pace=2)
    assert [(m.task_id, m.new_due) for m in moves] == [(1, d(16)), (2, d(16)), (3, d(21))]
    assert all(m.reason == "overdue" for m in moves)
    assert moves[0].days_shifted == 15


def test_on_track_plan_changes_nothing():
    tasks = [OpenTask(1, "a", d(17)), OpenTask(2, "b", d(24)), OpenTask(3, "c", d(31))]
    assert build_plan(tasks, today=TODAY, pace=2) == []


def test_order_is_kept_and_no_task_is_due_before_the_one_before_it():
    tasks = [OpenTask(i, f"t{i}", d(1 + i)) for i in range(1, 9)]  # all overdue
    moves = build_plan(tasks, today=TODAY, pace=2)
    dues = [m.new_due for m in sorted(moves, key=lambda m: m.task_id)]
    assert dues == sorted(dues) and min(dues) >= TODAY


def test_week_cap_is_respected():
    tasks = [OpenTask(i, f"t{i}", d(1)) for i in range(1, 11)]
    moves = build_plan(tasks, today=TODAY, pace=3)
    from collections import Counter
    weeks = Counter((m.new_due.toordinal() - 1) // 7 for m in moves)  # Monday-based weeks
    assert max(weeks.values()) <= 3


def test_future_tasks_never_move_earlier_and_a_full_week_pushes_them_later():
    tasks = [OpenTask(1, "late", d(10)), OpenTask(2, "soon", d(18))]
    moves = build_plan(tasks, today=TODAY, pace=1)
    assert [(m.task_id, m.new_due, m.reason) for m in moves] == [
        (1, d(16), "overdue"), (2, d(21), "week was full")]
    assert all(m.new_due >= TODAY for m in moves)


# ── request ids, clean 500s, readiness ────────────────────────────────────
def _app(db_ok=True):
    app = FastAPI()

    def check():
        if not db_ok:
            raise RuntimeError("db down")

    observability.install(app, db_check=check, extras=lambda: {"ai_configured": True})

    @app.get("/boom")
    def boom():
        raise ValueError("secret internal detail")

    @app.get("/ok")
    def ok():
        return {"ok": True}

    return TestClient(app, raise_server_exceptions=False)


def test_every_response_has_a_request_id_and_caller_ids_are_kept():
    c = _app()
    r = c.get("/ok")
    assert len(r.headers["x-request-id"]) == 12 and "x-process-time" in r.headers
    assert c.get("/ok", headers={"X-Request-ID": "abc-123"}).headers["x-request-id"] == "abc-123"


def test_unexpected_error_is_a_clean_500_that_leaks_nothing():
    r = _app().get("/boom", headers={"X-Request-ID": "rid-9"})
    assert r.status_code == 500
    body = r.json()
    assert body["request_id"] == "rid-9" and "secret" not in r.text and "Traceback" not in r.text


def test_ready_check_reports_database_and_extras():
    ok = _app().get("/health/ready")
    assert ok.status_code == 200 and ok.json() == {"status": "ok", "database": "ok", "ai_configured": True}
    down = _app(db_ok=False).get("/health/ready")
    assert down.status_code == 503 and down.json()["database"] == "down"


# ── BM25 keyword search (our own ranking) ─────────────────────────────────
def test_bm25_ranks_the_right_resources_first():
    kb = KnowledgeBase()
    for query, word in [("learn docker containers", "docker"), ("sql joins and queries", "sql"),
                        ("behavioural interview star method", "interview")]:
        hits = kb.keyword_search(query, top_k=3)
        assert hits and all(h.method == "keyword" for h in hits)
        top = hits[0].resource
        assert word in (top.title + " " + top.tags).lower(), (query, top.title)
        assert hits[0].score >= hits[-1].score


def test_bm25_returns_nothing_for_unrelated_or_empty_questions():
    kb = KnowledgeBase()
    assert kb.keyword_search("xyzzy plugh", top_k=3) == []
    assert kb.keyword_search("tell me a joke about cats", top_k=3) == []
    assert kb.keyword_search("   ", top_k=3) == []