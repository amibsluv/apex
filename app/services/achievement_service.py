"""Achievements, XP, day streaks and the leaderboard.

Nothing is stored separately: everything is calculated from the real saved activity
(tests, finished lessons, questions to the AI Tutor), so it can never be out of date.
"""
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AssessmentAttempt, Conversation, LessonProgress, Message, User

XP_PER_LESSON = 10
XP_PER_QUESTION = 2          # question to the AI Tutor
MAX_TUTOR_XP = 100           # so nobody gets XP only by chatting
XP_PER_LEVEL = 100

# code, what is counted, goal
BADGES = [
    ("first_test", "tests", 1),
    ("five_tests", "tests", 5),
    ("adaptive", "adaptive_tests", 1),
    ("explorer", "subjects", 3),
    ("all_rounder", "subjects", 7),
    ("ready_70", "best_readiness", 70),
    ("ready_90", "best_readiness", 90),
    ("perfect", "perfect_tests", 1),
    ("improver", "best_jump", 10),
    ("learner", "lessons", 5),
    ("scholar", "lessons", 20),
    ("curious", "questions", 10),
    ("streak_3", "best_streak", 3),
    ("streak_7", "best_streak", 7),
]


def test_xp(score: float) -> int:
    return 20 + round(score / 5)          # 20 for taking a test + up to 20 for the score


def streaks(days: set) -> tuple:
    """(current streak, best streak) in days. The current streak still counts if the
    student was active yesterday but not yet today."""
    if not days:
        return 0, 0
    best = run = 0
    previous = None
    for day in sorted(days):
        run = run + 1 if previous and day - previous == timedelta(days=1) else 1
        best = max(best, run)
        previous = day
    today = date.today()
    start = today if today in days else today - timedelta(days=1)
    current = 0
    while start in days:
        current += 1
        start -= timedelta(days=1)
    return current, best


def stats(db: Session, user: User) -> dict:
    attempts = list(db.scalars(select(AssessmentAttempt).where(AssessmentAttempt.user_id == user.id)
                               .order_by(AssessmentAttempt.id)))
    lessons = list(db.scalars(select(LessonProgress).where(LessonProgress.user_id == user.id)))
    message_dates = list(db.scalars(select(Message.created_at).join(Conversation)
                                    .where(Conversation.user_id == user.id, Message.role == "student")))

    best_jump, last_by_subject = 0, {}
    for a in attempts:
        if a.subject in last_by_subject:
            best_jump = max(best_jump, a.readiness - last_by_subject[a.subject])
        last_by_subject[a.subject] = a.readiness

    days = {a.created_at.date() for a in attempts} | {l.completed_at.date() for l in lessons} \
        | {d.date() for d in message_dates}
    current, best = streaks(days)
    xp = (sum(test_xp(a.score) for a in attempts) + XP_PER_LESSON * len(lessons)
          + min(MAX_TUTOR_XP, XP_PER_QUESTION * len(message_dates)))
    return {
        "tests": len(attempts),
        "adaptive_tests": sum(a.mode == "adaptive" for a in attempts),
        "subjects": len({a.subject for a in attempts}),
        "best_readiness": max((a.readiness for a in attempts), default=0),
        "perfect_tests": sum(a.score >= 100 for a in attempts),
        "best_jump": best_jump,
        "lessons": len(lessons),
        "questions": len(message_dates),
        "streak": current,
        "best_streak": best,
        "active_today": date.today() in days,
        "xp": xp,
    }


def unlocked_codes(s: dict) -> set:
    return {code for code, field, goal in BADGES if s[field] >= goal}


def achievements(db: Session, user: User) -> dict:
    s = stats(db, user)
    badges = [{"code": code, "unlocked": s[field] >= goal, "value": min(s[field], goal), "goal": goal}
              for code, field, goal in BADGES]
    return {
        "xp": s["xp"],
        "level": s["xp"] // XP_PER_LEVEL + 1,
        "level_progress": s["xp"] % XP_PER_LEVEL,
        "streak": s["streak"],
        "best_streak": s["best_streak"],
        "active_today": s["active_today"],
        "stats": s,
        "badges": badges,
        "unlocked": sum(b["unlocked"] for b in badges),
    }


def short_name(user: User) -> str:
    """First name + first letter of the last name (privacy on a public list)."""
    if user.student:
        return f"{user.student.first_name} {user.student.last_name[:1]}."
    parts = user.full_name.split()
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][:1]}."


def leaderboard(db: Session, current_user: User, limit: int = 10) -> dict:
    # only students (role "user") who did at least one activity
    active_ids = set(db.scalars(select(AssessmentAttempt.user_id).distinct())) \
        | set(db.scalars(select(LessonProgress.user_id).distinct()))
    users = list(db.scalars(select(User).where(User.role == "user", User.id.in_(active_ids))))

    rows = []
    for u in users:
        s = stats(db, u)
        rows.append({"user_id": u.id, "name": short_name(u),
                     "school": u.student.school.name if u.student else None,
                     "xp": s["xp"], "level": s["xp"] // XP_PER_LEVEL + 1, "streak": s["streak"],
                     "badges": len(unlocked_codes(s)), "is_me": u.id == current_user.id})
    rows.sort(key=lambda r: (-r["xp"], r["name"]))
    for place, row in enumerate(rows, start=1):
        row["place"] = place
    me = next((r for r in rows if r["is_me"]), None)
    return {"top": rows[:limit], "me": me, "total": len(rows)}

