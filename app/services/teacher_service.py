"""Teacher analytics: a teacher sees only the students of their own school."""
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import School, Student, User
from app.question_bank import STUDY_PLAN, subject_name, topic_name
from app.services.intelligence_service import done_lessons, find_questions, latest_attempts, subjects_list

SUPPORT_READINESS = 50   # below this readiness a student "needs support"
DIFFICULT_TOPIC = 60     # class average below this = topic needs attention


def teacher_school(db: Session, user: User, school_id: int | None) -> School:
    """Teachers: always their own school. Admin: any school (school_id parameter)."""
    if user.role == "teacher":
        if user.school_id is None:
            raise HTTPException(status_code=400, detail="Your teacher account is not linked to a school yet. Ask the admin.")
        if school_id and school_id != user.school_id:
            raise HTTPException(status_code=403, detail="You can only see the students of your own school")
        school_id = user.school_id
    if not school_id:
        raise HTTPException(status_code=400, detail="Choose a school (school_id)")
    school = db.get(School, school_id)
    if school is None:
        raise HTTPException(status_code=404, detail=f"School with id {school_id} not found")
    return school


def class_report(db: Session, user: User, subject: str, school_id: int | None = None, lang: str = "en") -> dict:
    find_questions(subject)
    school = teacher_school(db, user, school_id)

    # student accounts of this school (accounts linked to an olympiad student record)
    accounts = list(db.scalars(select(User).join(Student, User.student_id == Student.id)
                               .where(Student.school_id == school.id).order_by(Student.last_name)))
    school_students = len(list(db.scalars(select(Student.id).where(Student.school_id == school.id))))

    students, topic_sum, topic_count = [], {}, {}
    for account in accounts:
        attempts = latest_attempts(db, account, subject)
        row = {"user_id": account.id, "name": f"{account.student.first_name} {account.student.last_name}",
               "grade": account.student.grade, "tests": len(attempts), "score": None, "readiness": None,
               "change": None, "weak_topics": [], "path_progress": 0, "needs_support": False, "last_test": None}
        if attempts:
            latest = attempts[0]
            row.update({"score": latest.score, "readiness": latest.readiness,
                        "last_test": latest.created_at.strftime("%d.%m.%Y"),
                        "weak_topics": [topic_name(t, lang) for t, r in latest.topic_results.items()
                                        if r["percent"] < 50]})
            if len(attempts) > 1:
                row["change"] = latest.readiness - attempts[1].readiness
            row["needs_support"] = latest.readiness < SUPPORT_READINESS or (row["change"] or 0) < -5
            for topic, r in latest.topic_results.items():
                topic_sum[topic] = topic_sum.get(topic, 0) + r["percent"]
                topic_count[topic] = topic_count.get(topic, 0) + 1
            # learning path completion: lessons done among the student's weak/review topics
            todo = [(t, lesson) for t, r in latest.topic_results.items() if r["percent"] < 80
                    for lesson in STUDY_PLAN.get(t, [])]
            done = done_lessons(db, account, subject)
            row["path_progress"] = round(sum(item in done for item in todo) * 100 / len(todo)) if todo else 100
        students.append(row)

    tested = [s for s in students if s["readiness"] is not None]
    topics = sorted(({"topic": t, "label": topic_name(t, lang), "average": round(topic_sum[t] / topic_count[t]),
                      "students": topic_count[t]} for t in topic_sum), key=lambda x: x["average"])
    return {
        "school": school.to_dict(),
        "subject": subject,
        "subject_name": subject_name(subject, lang),
        "subjects": subjects_list(lang),
        "students": students,
        "summary": {
            "school_students": school_students,
            "accounts": len(accounts),
            "tested": len(tested),
            "average_readiness": round(sum(s["readiness"] for s in tested) / len(tested)) if tested else None,
            "average_score": round(sum(s["score"] for s in tested) / len(tested), 1) if tested else None,
            "need_support": sum(s["needs_support"] for s in students),
        },
        "topics": topics,
        "difficult_topics": [t["label"] for t in topics if t["average"] < DIFFICULT_TOPIC],
    }
