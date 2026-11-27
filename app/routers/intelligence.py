from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.dependencies import get_current_user
from app.models import User
from app.schemas.intelligence import AssessmentSubmit, TutorRequest
from app.services import intelligence_service

# Every endpoint needs a logged-in user; each user sees only their own results.
router = APIRouter(prefix="/api/intelligence", tags=["APEX Intelligence"])


@router.get("/test/{subject}")
def get_test(subject: str, current_user: User = Depends(get_current_user)):
    return intelligence_service.get_test(subject)


@router.post("/test", status_code=201)
def submit_test(data: AssessmentSubmit, db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    return intelligence_service.submit_test(db, data, current_user)


@router.get("/dashboard")
def dashboard(subject: str = "Mathematics", db: Session = Depends(get_db),
              current_user: User = Depends(get_current_user)):
    return intelligence_service.dashboard(db, current_user, subject)


@router.post("/tutor")
def tutor(data: TutorRequest, db: Session = Depends(get_db),
          current_user: User = Depends(get_current_user)):
    return intelligence_service.ask_tutor(db, current_user, data)
