"""Evidence endpoints (feature 5). Login required; only your own tasks.

    GET  /tasks/{id}/evidence               history of proofs for this task
    POST /tasks/{id}/evidence/github        {"url"}                       project tasks
    POST /tasks/{id}/evidence/certificate   {"url"}                       course tasks
    POST /tasks/{id}/evidence/screenshot    {"image_base64","mime_type"}  practical tasks (Gemini reads the image)
    POST /tasks/{id}/quiz                   -> {"token","questions":[...]}   learning tasks (Gemini writes the quiz)
    POST /tasks/{id}/quiz/submit            {"token","answers":[0-3,...]}    -> graded by our code

Accepted evidence marks the task completed. Rejected evidence returns the reason and changes nothing.
The image is sent as base64 text in JSON (browser: FileReader.readAsDataURL) so no extra upload library is needed.
"""
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.dependencies import chat_rate_limit, get_current_user, get_db
from app.models.user import User
from app.services import evidence_service
from app.services.evidence_service import EvidenceItem, EvidenceResult, QuizOut

router = APIRouter(prefix="/tasks", tags=["Evidence"])


class LinkIn(BaseModel):
    url: str = Field(min_length=8, max_length=300)


class ScreenshotIn(BaseModel):
    image_base64: str = Field(min_length=100, max_length=6_000_000)
    mime_type: Literal["image/png", "image/jpeg", "image/webp"]


class QuizAnswersIn(BaseModel):
    token: str = Field(min_length=20, max_length=4000)
    answers: list[int] = Field(min_length=1, max_length=20)


@router.get("/{task_id}/evidence", response_model=list[EvidenceItem])
def evidence_history(task_id: int, user: User = Depends(get_current_user), db=Depends(get_db)):
    return evidence_service.list_evidence(db, user.id, task_id)


@router.post("/{task_id}/evidence/github", response_model=EvidenceResult)
async def github(task_id: int, data: LinkIn, user: User = Depends(get_current_user), db=Depends(get_db)):
    return await evidence_service.submit_github(db, user.id, task_id, data.url)


@router.post("/{task_id}/evidence/certificate", response_model=EvidenceResult)
async def certificate(task_id: int, data: LinkIn, user: User = Depends(get_current_user), db=Depends(get_db)):
    return await evidence_service.submit_certificate(db, user.id, task_id, data.url)


@router.post("/{task_id}/evidence/screenshot", response_model=EvidenceResult, dependencies=[Depends(chat_rate_limit)])
async def screenshot(task_id: int, data: ScreenshotIn, user: User = Depends(get_current_user), db=Depends(get_db)):
    return await evidence_service.submit_screenshot(db, user.id, task_id, data.image_base64, data.mime_type)


@router.post("/{task_id}/quiz", response_model=QuizOut, dependencies=[Depends(chat_rate_limit)])
async def new_quiz(task_id: int, user: User = Depends(get_current_user), db=Depends(get_db)):
    return await evidence_service.create_quiz(db, user.id, task_id)


@router.post("/{task_id}/quiz/submit", response_model=EvidenceResult)
async def submit_quiz(task_id: int, data: QuizAnswersIn, user: User = Depends(get_current_user), db=Depends(get_db)):
    return await evidence_service.submit_quiz(db, user.id, task_id, data.token, data.answers)