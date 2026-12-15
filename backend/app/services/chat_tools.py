"""Tools (function calling) the chatbot can use to read the learner's REAL data.

Function calling in short: we describe functions to Gemini (name, purpose, inputs). When a question needs
one, Gemini does not answer yet; it replies "please call get_readiness_score". Our code runs the function
against the database and returns the result, and Gemini then writes the answer from real numbers instead
of guessing. The model never touches the database itself, and every tool is read-only and limited to the
logged-in user's own data (the user id comes from the login token, never from the model).
"""
from __future__ import annotations

from datetime import date
from typing import Callable

from fastapi.concurrency import run_in_threadpool
from google.genai import types
from sqlalchemy.orm import Session

from app.repositories import dream_repository, roadmap_repository, task_repository
from app.services import readiness_service
from app.utils.constants import TASK_COMPLETED

DECLARATIONS = [
    types.FunctionDeclaration(
        name="get_progress_summary",
        description=("Get the learner's current progress on their roadmap: tasks finished, total tasks, "
                     "percent complete, overdue tasks and the next open tasks with due dates.")),
    types.FunctionDeclaration(
        name="get_readiness_score",
        description=("Get the learner's career readiness score (0-100), its level label, the parts it is made "
                     "of and the suggested next step.")),
]


class ToolBox:
    """The functions available for ONE chat request. Holds who is asking, never what the model says."""

    def __init__(self, user_id: int, dream_id: int | None, session_factory: Callable[[], Session]) -> None:
        self.user_id, self.dream_id, self._session_factory = user_id, dream_id, session_factory

    async def execute(self, name: str, args: dict) -> dict:
        handlers = {"get_progress_summary": self._progress, "get_readiness_score": self._readiness}
        if name not in handlers:
            return {"error": f"unknown tool {name}"}
        return await run_in_threadpool(self._run, handlers[name])

    def _run(self, handler) -> dict:
        with self._session_factory() as db:
            dream = self._dream(db)
            if dream is None:
                return {"error": "The learner has no career goal yet."}
            return handler(db, dream)

    def _dream(self, db: Session):
        if self.dream_id is not None:
            return dream_repository.get_dream(db, self.dream_id, self.user_id)  # None if not theirs
        dreams = dream_repository.list_dreams(db, self.user_id)  # newest first
        return dreams[0] if dreams else None

    @staticmethod
    def _progress(db: Session, dream) -> dict:
        roadmaps = roadmap_repository.list_roadmaps(db, dream.id)
        if not roadmaps:
            return {"career": dream.title, "note": "No roadmap has been created for this goal yet."}
        tasks = task_repository.list_tasks_for_roadmap(db, roadmaps[0].id)
        open_tasks = sorted((t for t in tasks if t.status != TASK_COMPLETED), key=lambda t: t.due_date)
        today = date.today()
        total, done = len(tasks), len(tasks) - len(open_tasks)
        return {
            "career": dream.title, "roadmap": roadmaps[0].title,
            "tasks_completed": done, "tasks_total": total,
            "percent_complete": round(100 * done / total, 1) if total else 0.0,
            "overdue_tasks": sum(1 for t in open_tasks if t.due_date < today),
            "next_tasks": [{"title": t.title, "due": t.due_date.isoformat()} for t in open_tasks[:5]],
        }

    @staticmethod
    def _readiness(db: Session, dream) -> dict:
        r = readiness_service.get_readiness(db, dream.user_id, dream.id, record_snapshot=False)
        return {"score": r.score, "level": r.level, "tasks_completed": r.completed_tasks,
                "tasks_total": r.total_tasks, "overdue_tasks": r.overdue_tasks, "next_step": r.next_step,
                "parts": [{"name": c.label, "points": round(c.points, 1), "detail": c.detail} for c in r.components]}