"""
evidence.py  (model; written by Riya for the evidence feature, to be adopted by Ananya, M1 Database)

What it is for:
    The "evidence" table: one row for every proof a learner submits for a task (accepted or rejected).
    It keeps the history, lets us reject a link or screenshot that was already used, and limits quiz retries.

Columns: id, task_id, user_id, evidence_type, reference, content_hash, status, score, feedback, created_at.

    evidence_type  github_link / certificate / quiz / screenshot   (see EVIDENCE_FOR_TASK_TYPE in constants.py)
    reference      what was submitted: a link, or "image/png 12345 bytes" (images themselves are not stored)
    content_hash   fingerprint of the submission (link, image or quiz token) used to detect re-use
    status         accepted / rejected
    score          0..1 (quiz score, AI confidence, or share of repository checks passed)
    feedback       the explanation shown to the learner
"""
from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Evidence(Base):
    __tablename__ = "evidence"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    evidence_type: Mapped[str] = mapped_column(String(20))
    reference: Mapped[str] = mapped_column(String(500))
    content_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(20))
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    feedback: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))