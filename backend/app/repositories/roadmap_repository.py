"""
roadmap_repository.py  (M1 Database, owner: Ananya)

What it is for:
    All database reads and writes for "roadmaps" and their "milestones".

Who uses it:
    Riya's roadmap_service, analytics_service, chat and replan services.

What it contains:
    Original functions (no owner check; the caller must check the owner first):
      create_roadmap(db, dream_id, title, summary=None, source="ai") -> Roadmap
      get_roadmap(db, roadmap_id) -> Roadmap or None
      list_roadmaps(db, dream_id) -> list of Roadmap, newest first
      delete_roadmap(db, roadmap_id) -> True if deleted, False if not found
      add_milestone(db, roadmap_id, title, description=None, order_index=0,
                    target_date=None) -> Milestone
      list_milestones(db, roadmap_id) -> list of Milestone, in order

    Owner-checked functions (return None / [] / False if the roadmap is not the user's):
      create_roadmap_for_user(db, dream_id, user_id, title, summary=None,
                              source="ai", intake_json=None) -> Roadmap or None
      get_roadmap_for_user(db, roadmap_id, user_id) -> Roadmap or None
      list_roadmaps_for_user(db, dream_id, user_id) -> list of Roadmap
      delete_roadmap_for_user(db, roadmap_id, user_id) -> bool
      add_milestone_for_user(db, roadmap_id, user_id, title, description=None,
                             order_index=0, target_date=None) -> Milestone or None
      list_milestones_for_user(db, roadmap_id, user_id) -> list of Milestone

Note:
    A roadmap belongs to a dream, and a dream belongs to a user. The
    owner-checked functions join to the dream and compare its user_id.
"""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.dream import Dream
from app.models.milestone import Milestone
from app.models.roadmap import Roadmap


def create_roadmap(db: Session, dream_id: int, title: str,
                   summary: str | None = None, source: str = "ai") -> Roadmap:
    """Save a new roadmap. source is "ai" or "user"."""
    roadmap = Roadmap(dream_id=dream_id, title=title, summary=summary, source=source)
    db.add(roadmap)
    db.commit()
    db.refresh(roadmap)
    return roadmap


def get_roadmap(db: Session, roadmap_id: int) -> Roadmap | None:
    """Find one roadmap by id. Does NOT check who owns it."""
    return db.get(Roadmap, roadmap_id)


def list_roadmaps(db: Session, dream_id: int) -> list[Roadmap]:
    """All roadmaps of one dream, newest first. Does NOT check who owns the dream."""
    return list(db.scalars(
        select(Roadmap).where(Roadmap.dream_id == dream_id).order_by(Roadmap.id.desc())
    ))


def delete_roadmap(db: Session, roadmap_id: int) -> bool:
    """Delete a roadmap and, by cascade, its milestones and tasks. No owner check."""
    roadmap = db.get(Roadmap, roadmap_id)
    if roadmap is None:
        return False
    db.delete(roadmap)
    db.commit()
    return True


def add_milestone(db: Session, roadmap_id: int, title: str,
                  description: str | None = None, order_index: int = 0,
                  target_date: date | None = None) -> Milestone:
    """Add one milestone to a roadmap. No owner check."""
    milestone = Milestone(roadmap_id=roadmap_id, title=title, description=description,
                          order_index=order_index, target_date=target_date)
    db.add(milestone)
    db.commit()
    db.refresh(milestone)
    return milestone


def list_milestones(db: Session, roadmap_id: int) -> list[Milestone]:
    """Milestones of one roadmap, in their planned order. No owner check."""
    return list(db.scalars(
        select(Milestone).where(Milestone.roadmap_id == roadmap_id)
        .order_by(Milestone.order_index, Milestone.id)
    ))


# ---------- owner-checked versions ----------

def create_roadmap_for_user(db: Session, dream_id: int, user_id: int, title: str,
                            summary: str | None = None, source: str = "ai",
                            intake_json: str | None = None) -> Roadmap | None:
    """Save a roadmap only if the dream belongs to this user. Also saves intake_json."""
    dream = db.scalar(select(Dream).where(Dream.id == dream_id, Dream.user_id == user_id))
    if dream is None:
        return None  # not this user's dream
    roadmap = Roadmap(dream_id=dream_id, title=title, summary=summary,
                      source=source, intake_json=intake_json)
    db.add(roadmap)
    db.commit()
    db.refresh(roadmap)
    return roadmap


def get_roadmap_for_user(db: Session, roadmap_id: int, user_id: int) -> Roadmap | None:
    """Find one roadmap only if its dream belongs to this user."""
    return db.scalar(
        select(Roadmap)
        .join(Dream, Roadmap.dream_id == Dream.id)
        .where(Roadmap.id == roadmap_id, Dream.user_id == user_id)
    )


def list_roadmaps_for_user(db: Session, dream_id: int, user_id: int) -> list[Roadmap]:
    """Roadmaps of one dream (newest first), only if the dream is this user's."""
    return list(db.scalars(
        select(Roadmap)
        .join(Dream, Roadmap.dream_id == Dream.id)
        .where(Roadmap.dream_id == dream_id, Dream.user_id == user_id)
        .order_by(Roadmap.id.desc())
    ))


def delete_roadmap_for_user(db: Session, roadmap_id: int, user_id: int) -> bool:
    """Delete a roadmap (and its milestones and tasks) only if it is this user's."""
    roadmap = get_roadmap_for_user(db, roadmap_id, user_id)
    if roadmap is None:
        return False
    db.delete(roadmap)
    db.commit()
    return True


def add_milestone_for_user(db: Session, roadmap_id: int, user_id: int, title: str,
                           description: str | None = None, order_index: int = 0,
                           target_date: date | None = None) -> Milestone | None:
    """Add a milestone only if the roadmap is this user's. Returns None otherwise."""
    if get_roadmap_for_user(db, roadmap_id, user_id) is None:
        return None
    return add_milestone(db, roadmap_id, title, description, order_index, target_date)


def list_milestones_for_user(db: Session, roadmap_id: int, user_id: int) -> list[Milestone]:
    """Milestones of a roadmap, only if the roadmap is this user's."""
    return list(db.scalars(
        select(Milestone)
        .join(Roadmap, Milestone.roadmap_id == Roadmap.id)
        .join(Dream, Roadmap.dream_id == Dream.id)
        .where(Milestone.roadmap_id == roadmap_id, Dream.user_id == user_id)
        .order_by(Milestone.order_index, Milestone.id)
    ))