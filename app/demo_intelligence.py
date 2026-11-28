"""Demo accounts for APEX Intelligence (so the teacher dashboard is not empty).

The test results are created by really taking the tests through the same service
(answers are graded and saved), they are not written as fixed numbers.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AssessmentAttempt, LessonProgress, Student, User
from app.question_bank import QUESTIONS
from app.schemas.intelligence import AssessmentSubmit
from app.security import hash_password
from app.services.intelligence_service import submit_test

# email, name, password, student id, [topics answered correctly in test 1, in test 2]
DEMO_STUDENTS = [
    ("madina@apex.tj", "Madina Saidova", "Student12345", 2,
     [["Algebra", "Logic"], ["Algebra", "Logic", "Number Theory"]]),
    ("behruz@apex.tj", "Behruz Nazarov", "Student12345", 3,
     [["Logic", "Algebra"], ["Logic"]]),
]


def take_test(db: Session, user: User, correct_topics: list, easy_only_topics: tuple = ()):
    answers = {}
    for q in QUESTIONS["Mathematics"]:
        if q["topic"] in correct_topics or (q["topic"] in easy_only_topics and q["difficulty"] == 1):
            answers[q["id"]] = q["answer"]
        else:
            answers[q["id"]] = "0"
    submit_test(db, AssessmentSubmit(subject="Mathematics", answers=answers, time_spent=600), user)


def setup_demo_intelligence(db: Session):
    """Links the demo accounts to school 1 / its students. Safe to run many times."""
    students = {s.id: s for s in db.scalars(select(Student).where(Student.school_id == 1))}
    if not students:
        return

    teacher = db.scalar(select(User).where(User.email == "teacher@apex.tj"))
    if teacher and teacher.school_id is None:
        teacher.school_id = 1
    user = db.scalar(select(User).where(User.email == "user@apex.tj"))
    if user and user.student_id is None and 1 in students:
        user.student_id = 1
    db.commit()

    for email, name, password, student_id, tests in DEMO_STUDENTS:
        if student_id not in students:
            continue
        account = db.scalar(select(User).where(User.email == email))
        if account is None:
            account = User(email=email, full_name=name, hashed_password=hash_password(password), role="user")
            db.add(account)
            db.commit()
        if account.student_id is None:
            account.student_id = student_id
            db.commit()
        has_tests = db.scalar(select(AssessmentAttempt.id).where(AssessmentAttempt.user_id == account.id).limit(1))
        if not has_tests:
            for correct_topics in tests:
                take_test(db, account, correct_topics, easy_only_topics=("Geometry",))
            db.add(LessonProgress(user_id=account.id, subject="Mathematics", topic="Geometry",
                                  lesson="Angles in triangles and polygons"))
            db.commit()
