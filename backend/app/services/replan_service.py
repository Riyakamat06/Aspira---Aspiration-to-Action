"""Adaptive re-planning (feature 11): our own algorithm, no AI.

When a learner falls behind, the unfinished tasks are re-scheduled instead of staying "overdue" forever:

1. Finished tasks are never touched.
2. Open tasks keep their ORIGINAL ORDER (the roadmap is a sequence: later tasks build on earlier ones).
3. Overdue tasks restart from today; tasks that are not due yet never move earlier than planned.
4. A task can never be due before the task before it.
5. No week gets more tasks than the learner's own planned pace (the busiest or average week of the original plan),
   so catching up never piles everything into one week.

``build_plan`` is a pure function (dates in, dates out), so it is easy to test and explain.
``preview`` / ``apply`` connect it to the database for the API.
"""
from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Sequence

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.repositories import task_repository
from app.services.roadmap_service import get_owned_roadmap
from app.utils.constants import TASK_COMPLETED

MAX_PACE = 7  # never plan more than this many tasks in a week


@dataclass(frozen=True)
class OpenTask:
    id: int
    title: str
    due: date


class TaskMove(BaseModel):
    task_id: int
    title: str
    old_due: date
    new_due: date
    days_shifted: int
    reason: str  # "overdue" | "pushed by earlier tasks" | "week was full"


class ReplanPlan(BaseModel):
    roadmap_id: int
    as_of: date
    pace_per_week: int
    open_tasks: int
    overdue_tasks: int
    moves: list[TaskMove]
    original_finish: date | None = None
    new_finish: date | None = None
    delay_days: int = 0
    message: str
    applied: bool = False


def _week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def pace_per_week(all_dues: Sequence[date]) -> int:
    """The learner's planned pace (1..MAX_PACE): the larger of the average and the busiest week of the plan."""
    if not all_dues:
        return 1
    weeks = max(1, math.ceil(((max(all_dues) - min(all_dues)).days + 1) / 7))
    average = math.ceil(len(all_dues) / weeks)
    busiest = max(Counter(_week_start(d) for d in all_dues).values())
    return max(1, min(MAX_PACE, max(average, busiest)))


def build_plan(open_tasks: Sequence[OpenTask], *, today: date, pace: int) -> list[TaskMove]:
    """Return the tasks whose due date must change, in roadmap order (tasks that stay put are not listed)."""
    ordered = sorted(open_tasks, key=lambda t: (t.due, t.id))
    per_week: Counter = Counter()
    moves: list[TaskMove] = []
    previous = today
    for t in ordered:
        overdue = t.due < today
        candidate = max(today if overdue else t.due, previous)
        reason = "overdue" if overdue else "pushed by earlier tasks"
        while per_week[_week_start(candidate)] >= pace:
            candidate = _week_start(candidate) + timedelta(days=7)
            if not overdue and candidate > t.due:
                reason = "week was full"
        per_week[_week_start(candidate)] += 1
        previous = candidate
        if candidate != t.due:
            moves.append(TaskMove(task_id=t.id, title=t.title, old_due=t.due, new_due=candidate,
                                  days_shifted=(candidate - t.due).days, reason=reason))
    return moves


def _plan_for(db: Session, user_id: int, roadmap_id: int, today: date) -> tuple[ReplanPlan, list]:
    roadmap, _dream = get_owned_roadmap(db, user_id, roadmap_id)
    tasks = task_repository.list_tasks_for_roadmap(db, roadmap.id)
    open_rows = [t for t in tasks if t.status != TASK_COMPLETED]
    pace = pace_per_week([t.due_date for t in tasks])
    moves = build_plan([OpenTask(t.id, t.title, t.due_date) for t in open_rows], today=today, pace=pace)
    overdue = sum(1 for t in open_rows if t.due_date < today)
    old_finish = max((t.due_date for t in open_rows), default=None)
    new_finish = max([m.new_due for m in moves] + ([old_finish] if old_finish else []), default=None)
    delay = (new_finish - old_finish).days if old_finish and new_finish else 0
    if not open_rows:
        msg = "All tasks are finished. Nothing to re-plan."
    elif not moves:
        msg = "You are on track. No dates need to change."
    else:
        msg = (f"{len(moves)} of {len(open_rows)} open tasks get new dates "
               f"({overdue} were overdue). Your plan now finishes {delay} day(s) later than before.")
    plan = ReplanPlan(roadmap_id=roadmap.id, as_of=today, pace_per_week=pace, open_tasks=len(open_rows),
                      overdue_tasks=overdue, moves=moves, original_finish=old_finish, new_finish=new_finish,
                      delay_days=max(delay, 0), message=msg)
    return plan, open_rows


def preview(db: Session, user_id: int, roadmap_id: int, *, today: date | None = None) -> ReplanPlan:
    """What would change? Nothing is saved."""
    return _plan_for(db, user_id, roadmap_id, today or date.today())[0]


def apply(db: Session, user_id: int, roadmap_id: int, *, today: date | None = None) -> ReplanPlan:
    """Save the new due dates in ONE transaction."""
    plan, rows = _plan_for(db, user_id, roadmap_id, today or date.today())
    by_id = {t.id: t for t in rows}
    try:
        for m in plan.moves:
            by_id[m.task_id].due_date = m.new_due
        db.commit()
    except Exception:
        db.rollback()
        raise
    plan.applied = True
    return plan