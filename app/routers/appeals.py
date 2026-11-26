from enum import Enum

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.dependencies import admin_only, get_current_user
from app.models import User
from app.schemas.appeal import AppealCreate, AppealReview
from app.services import appeal_service

router = APIRouter(tags=["Appeals"])


class AppealStatus(str, Enum):
    pending = "pending"
    accepted = "accepted"
    rejected = "rejected"


# Any logged-in user can submit an appeal. It is saved as "their" appeal.
@router.post("/api/olympiads/{olympiad_id}/appeals", status_code=201)
def create_appeal(olympiad_id: int, appeal: AppealCreate, db: Session = Depends(get_db),
                  current_user: User = Depends(get_current_user)):
    return appeal_service.create_appeal(db, olympiad_id, appeal, current_user)


# Only the admin sees all appeals of an olympiad
@router.get("/api/olympiads/{olympiad_id}/appeals", dependencies=[Depends(admin_only)])
def get_appeals(olympiad_id: int, status: AppealStatus | None = None, db: Session = Depends(get_db)):
    return appeal_service.get_appeals(db, olympiad_id, status)


# A user sees only their own appeals
@router.get("/api/appeals/my")
def my_appeals(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return appeal_service.get_my_appeals(db, current_user)


# The owner or an admin can open one appeal; others get 403
@router.get("/api/appeals/{appeal_id}")
def get_appeal(appeal_id: int, db: Session = Depends(get_db),
               current_user: User = Depends(get_current_user)):
    return appeal_service.get_appeal_for_user(db, appeal_id, current_user)


# Only the admin decides
@router.patch("/api/appeals/{appeal_id}", dependencies=[Depends(admin_only)])
def review_appeal(appeal_id: int, review: AppealReview, db: Session = Depends(get_db)):
    return appeal_service.review_appeal(db, appeal_id, review)
