from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.dependencies import get_current_user, teacher_or_admin
from app.i18n import get_lang
from app.models import User
from app.schemas.intelligence import AdaptiveStep, AssessmentSubmit, LessonDone, TutorRequest
from app.services import achievement_service, intelligence_service, teacher_service, tutor_service

# Every endpoint needs a logged-in user; each user sees only their own data.
# lang (from the "X-Lang" header) chooses the language of questions and texts: en / ru / tg.
router = APIRouter(prefix="/api/intelligence", tags=["APEX Intelligence"])


# ---------- Tests ----------

@router.get("/test/{subject}")
def get_test(subject: str, lang: str = Depends(get_lang), current_user: User = Depends(get_current_user)):
    return intelligence_service.get_test(subject, lang)


@router.post("/adaptive")
def adaptive_step(data: AdaptiveStep, lang: str = Depends(get_lang),
                  current_user: User = Depends(get_current_user)):
    return intelligence_service.adaptive_step(data, lang)


@router.post("/test", status_code=201)
def submit_test(data: AssessmentSubmit, db: Session = Depends(get_db), lang: str = Depends(get_lang),
                current_user: User = Depends(get_current_user)):
    return intelligence_service.submit_test(db, data, current_user, lang)


# ---------- Dashboard and learning path ----------

@router.get("/dashboard")
def dashboard(subject: str = "Mathematics", db: Session = Depends(get_db), lang: str = Depends(get_lang),
              current_user: User = Depends(get_current_user)):
    return intelligence_service.dashboard(db, current_user, subject, lang)


@router.get("/overview")
def overview(db: Session = Depends(get_db), lang: str = Depends(get_lang),
             current_user: User = Depends(get_current_user)):
    return intelligence_service.overview(db, current_user, lang)


@router.post("/progress")
def set_lesson(data: LessonDone, db: Session = Depends(get_db),
               current_user: User = Depends(get_current_user)):
    return intelligence_service.set_lesson(db, current_user, data)


# ---------- Achievements ----------

@router.get("/achievements")
def my_achievements(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return achievement_service.achievements(db, current_user)


@router.get("/leaderboard")
def leaderboard(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return achievement_service.leaderboard(db, current_user)


# ---------- AI Tutor ----------

@router.post("/tutor")
def tutor(data: TutorRequest, db: Session = Depends(get_db),
          current_user: User = Depends(get_current_user)):
    return tutor_service.ask_tutor(db, current_user, data)


@router.get("/conversations")
def get_conversations(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return tutor_service.get_conversations(db, current_user)


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: int, db: Session = Depends(get_db),
                     current_user: User = Depends(get_current_user)):
    return tutor_service.get_conversation(db, conversation_id, current_user)


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: int, db: Session = Depends(get_db),
                        current_user: User = Depends(get_current_user)):
    tutor_service.delete_conversation(db, conversation_id, current_user)


# ---------- Teacher ----------

@router.get("/teacher")
def teacher_report(subject: str = "Mathematics", school_id: int | None = None, lang: str = Depends(get_lang),
                   db: Session = Depends(get_db), current_user: User = Depends(teacher_or_admin)):
    return teacher_service.class_report(db, current_user, subject, school_id, lang)
