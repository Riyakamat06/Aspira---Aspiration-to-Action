"""Adaptive re-planning endpoints (feature 11). Login required; only your own roadmaps.

    GET  /roadmaps/{id}/replan   preview: which tasks would get new dates (nothing is saved)
    POST /roadmaps/{id}/replan   apply the new dates (tasks already finished are never touched)
"""
from fastapi import APIRouter, Depends

from app.dependencies import get_current_user, get_db
from app.models.user import User
from app.services import replan_service
from app.services.replan_service import ReplanPlan

router = APIRouter(prefix="/roadmaps", tags=["Re-planning"])


@router.get("/{roadmap_id}/replan", response_model=ReplanPlan)
def preview_replan(roadmap_id: int, user: User = Depends(get_current_user), db=Depends(get_db)):
    return replan_service.preview(db, user.id, roadmap_id)


@router.post("/{roadmap_id}/replan", response_model=ReplanPlan)
def apply_replan(roadmap_id: int, user: User = Depends(get_current_user), db=Depends(get_db)):
    return replan_service.apply(db, user.id, roadmap_id)