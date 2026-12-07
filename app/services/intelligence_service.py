"""APEX Intelligence: tests (diagnostic + adaptive), Olympiad Readiness Score, learning path and progress.

lang = "en" / "ru" / "tg": the language of the texts sent back to the website.
Inside the database everything is saved with English keys (topic and lesson names).
"""
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.i18n import t
from app.models import AssessmentAttempt, LessonProgress, User
from app.question_bank import (QUESTIONS, STUDY_PLAN, lesson_name, subject_name, topic_name, tr)
from app.schemas.intelligence import AdaptiveStep, AssessmentSubmit, LessonDone
from app.services import achievement_service

DIFFICULTY_NAMES = {1: "easy", 2: "medium", 3: "hard"}
ADAPTIVE_LENGTH = 8      # questions in an adaptive test
START_LEVEL = 2          # adaptive test starts with a medium question


def find_questions(subject: str) -> list:
    if subject not in QUESTIONS:
        raise HTTPException(status_code=404, detail=f"No test for subject '{subject}'")
    return QUESTIONS[subject]


def subjects_list(lang: str) -> list:
    return [{"key": s, "name": subject_name(s, lang)} for s in QUESTIONS]


def public_question(q: dict, lang: str) -> dict:
    """A question WITHOUT the answer (answers never leave the server)."""
    options = None
    if q["options"]:
        options = [{"value": str(i), "label": tr(o, lang)} for i, o in enumerate(q["options"])]
    return {"id": q["id"], "topic": q["topic"], "topic_label": topic_name(q["topic"], lang),
            "difficulty": q["difficulty"], "text": tr(q["text"], lang), "options": options}


def answer_label(q: dict, value: str, lang: str) -> str:
    """How an answer looks for the student (the option text instead of its number)."""
    if q["options"] and value.isdigit() and int(value) < len(q["options"]):
        return tr(q["options"][int(value)], lang)
    return value


def topic_labels(topics, lang: str) -> dict:
    return {topic: topic_name(topic, lang) for topic in topics}


# ---------- 1. Diagnostic test (all questions) ----------

def get_test(subject: str, lang: str) -> dict:
    return {"subject": subject, "subject_name": subject_name(subject, lang),
            "questions": [public_question(q, lang) for q in find_questions(subject)]}


def is_correct(question: dict, given: str) -> bool:
    given = (given or "").strip()
    if question["options"]:
        return given == question["answer"]          # the number of the chosen option
    try:  # numerical answer: "10", "10.0" and "10,0" are all correct
        return abs(float(given.replace(",", ".")) - float(question["answer"])) < 1e-6
    except ValueError:
        return False


# ---------- 2. Adaptive test (one question at a time) ----------

def adaptive_step(data: AdaptiveStep, lang: str) -> dict:
    """Transparent rules, no randomness:
    - start with a medium question (level 2)
    - 2 correct answers in a row  -> level + 1 (max 3, hard)
    - 2 wrong answers in a row    -> level - 1 (min 1, easy) and the topic is marked "needs practice"
    - next question: not asked yet, closest to the current level, from the topic asked least so far
    """
    bank = find_questions(data.subject)
    by_id = {q["id"]: q for q in bank}
    length = min(ADAPTIVE_LENGTH, len(bank))

    level, right_streak, wrong_streak = START_LEVEL, 0, 0
    asked, topic_count, needs_practice, last_correct = [], {}, [], None
    for a in data.answers:
        q = by_id.get(a.id)
        if q is None or a.id in asked:
            raise HTTPException(status_code=400, detail=f"Unknown or repeated question id '{a.id}'")
        asked.append(a.id)
        topic_count[q["topic"]] = topic_count.get(q["topic"], 0) + 1
        last_correct = is_correct(q, a.answer)
        if last_correct:
            right_streak, wrong_streak = right_streak + 1, 0
            if right_streak == 2:
                level, right_streak = min(3, level + 1), 0
        else:
            wrong_streak, right_streak = wrong_streak + 1, 0
            if wrong_streak == 2:
                level, wrong_streak = max(1, level - 1), 0
                if q["topic"] not in needs_practice:
                    needs_practice.append(q["topic"])

    result = {"subject": data.subject, "asked": len(asked), "total": length, "level": level,
              "level_name": DIFFICULTY_NAMES[level], "last_correct": last_correct,
              "needs_practice": needs_practice, "topic_labels": topic_labels(needs_practice, lang),
              "done": len(asked) >= length, "question": None}
    if result["done"]:
        return result

    left = [q for q in bank if q["id"] not in asked]
    # closest difficulty first, then the topic asked least, then the order in the bank
    best = min(left, key=lambda q: (abs(q["difficulty"] - level), topic_count.get(q["topic"], 0),
                                    bank.index(q)))
    result["question"] = public_question(best, lang)
    return result


# ---------- 3. Grading and saving ----------

def add_result(table: dict, key: str, correct: bool):
    row = table.setdefault(key, {"correct": 0, "total": 0, "percent": 0})
    row["total"] += 1
    row["correct"] += int(correct)
    row["percent"] = round(row["correct"] * 100 / row["total"])


def submit_test(db: Session, data: AssessmentSubmit, user: User, lang: str = "en") -> dict:
    bank = find_questions(data.subject)
    if data.question_ids:   # adaptive test: grade only the questions that were asked
        unknown = set(data.question_ids) - {q["id"] for q in bank}
        if unknown:
            raise HTTPException(status_code=400, detail=f"Unknown question ids: {', '.join(sorted(unknown))}")
        questions = [q for q in bank if q["id"] in data.question_ids]
    else:
        questions = bank

    badges_before = achievement_service.unlocked_codes(achievement_service.stats(db, user))
    topics, difficulties, review = {}, {}, []
    points = max_points = correct_count = 0
    for q in questions:
        given = data.answers.get(q["id"], "")
        correct = is_correct(q, given)
        max_points += q["difficulty"]          # hard questions are worth more
        if correct:
            points += q["difficulty"]
            correct_count += 1
        add_result(topics, q["topic"], correct)
        add_result(difficulties, DIFFICULTY_NAMES[q["difficulty"]], correct)
        review.append({"id": q["id"], "topic": q["topic"], "topic_label": topic_name(q["topic"], lang),
                       "difficulty": DIFFICULTY_NAMES[q["difficulty"]], "text": tr(q["text"], lang),
                       "your_answer": answer_label(q, given, lang),
                       "correct_answer": answer_label(q, q["answer"], lang),
                       "is_correct": correct, "explanation": None if correct else tr(q["explanation"], lang)})

    score = round(points * 100 / max_points, 1)
    previous = latest_attempts(db, user, data.subject, limit=2)
    parts = readiness_parts(score, topics, difficulties, previous)
    readiness = round(sum(p["value"] * p["weight"] for p in parts.values()))

    attempt = AssessmentAttempt(user_id=user.id, subject=data.subject, score=score, mode=data.mode,
                                correct=correct_count, total=len(questions), time_spent=data.time_spent,
                                topic_results=topics, difficulty_results=difficulties,
                                readiness=readiness, readiness_parts=parts)
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    result = attempt.to_dict()
    result["subject_name"] = subject_name(data.subject, lang)
    result["topic_labels"] = topic_labels(topics, lang)
    result["incorrect"] = len(questions) - correct_count
    result["review"] = review
    result["weak_topics"] = [t_ for t_, r in topics.items() if r["percent"] < 50]
    result["previous_readiness"] = previous[0].readiness if previous else None
    result["next_steps"] = next_steps(topics, data.subject, lang)
    result["new_badges"] = new_badges(db, user, badges_before)
    return result


def new_badges(db: Session, user: User, before: set) -> list:
    after = achievement_service.unlocked_codes(achievement_service.stats(db, user))
    return sorted(after - before)


def next_steps(topics: dict, subject: str, lang: str) -> list:
    weak = sorted((t_ for t_, r in topics.items() if r["percent"] < 80), key=lambda x: topics[x]["percent"])
    steps = [t("step_study", lang, lesson=lesson_name(STUDY_PLAN[x][0], lang), topic=topic_name(x, lang))
             for x in weak[:2] if x in STUDY_PLAN]
    if weak:
        steps.append(t("step_tutor", lang, topic=topic_name(weak[0], lang)))
    steps.append(t("step_retake", lang, subject=subject_name(subject, lang)))
    return steps


# ---------- 4. Olympiad Readiness Score ----------

def readiness_parts(score: float, topics: dict, difficulties: dict, previous: list) -> dict:
    """Transparent formula. Uses this test AND earlier tests, never only one number.

    accuracy     40%  - points of this test
    hard         20%  - accuracy on hard questions
    consistency  15%  - how stable the last 3 scores are
    improvement  15%  - change compared with the previous test
    coverage     10%  - share of topics with at least 50%
    """
    hard = difficulties.get("hard", {"percent": 0})["percent"]
    recent = [score] + [p.score for p in previous]
    consistency = 100 - (max(recent) - min(recent)) if len(recent) > 1 else 50  # 50 = not known yet
    improvement = min(100, max(0, 50 + (score - previous[0].score))) if previous else 50
    coverage = round(sum(1 for r in topics.values() if r["percent"] >= 50) * 100 / len(topics))
    return {
        "accuracy": {"value": score, "weight": 0.40},
        "hard_questions": {"value": hard, "weight": 0.20},
        "consistency": {"value": round(consistency, 1), "weight": 0.15},
        "improvement": {"value": round(improvement, 1), "weight": 0.15},
        "topic_coverage": {"value": coverage, "weight": 0.10},
    }


def latest_attempts(db: Session, user: User, subject: str, limit: int = 10) -> list:
    query = (select(AssessmentAttempt)
             .where(AssessmentAttempt.user_id == user.id, AssessmentAttempt.subject == subject)
             .order_by(AssessmentAttempt.id.desc()).limit(limit))
    return list(db.scalars(query))


# ---------- 5. My Learning Path + progress ----------

def done_lessons(db: Session, user: User, subject: str) -> set:
    query = select(LessonProgress).where(LessonProgress.user_id == user.id, LessonProgress.subject == subject)
    return {(p.topic, p.lesson) for p in db.scalars(query)}


def learning_path(topics: dict, done: set, lang: str = "en") -> list:
    """Weakest topics first. Each topic becomes one week of the plan."""
    path = []
    for week, (topic, r) in enumerate(sorted(topics.items(), key=lambda item: item[1]["percent"]), start=1):
        if r["percent"] < 50:
            status = "focus"
        elif r["percent"] < 80:
            status = "review"
        else:
            status = "strong"
        lessons = [{"name": name, "label": lesson_name(name, lang), "done": (topic, name) in done}
                   for name in STUDY_PLAN.get(topic, [])]
        finished = sum(lesson["done"] for lesson in lessons)
        path.append({"week": week, "topic": topic, "topic_label": topic_name(topic, lang),
                     "percent": r["percent"], "status": status, "lessons": lessons,
                     "progress": round(finished * 100 / len(lessons)) if lessons else 100})
    return path


def next_activity(path: list, subject: str, lang: str = "en") -> dict:
    """The first unfinished lesson of a topic that still needs work."""
    for step in path:
        if step["status"] == "strong":
            continue
        for lesson in step["lessons"]:
            if not lesson["done"]:
                return {"type": "lesson", "topic": step["topic"], "lesson": lesson["name"],
                        "text": t("next_lesson", lang, lesson=lesson["label"], topic=step["topic_label"],
                                  week=step["week"])}
    return {"type": "test", "topic": None, "lesson": None,
            "text": t("next_test", lang, subject=subject_name(subject, lang))}


def set_lesson(db: Session, user: User, data: LessonDone) -> dict:
    topics = {q["topic"] for q in find_questions(data.subject)}
    if data.topic not in topics or data.lesson not in STUDY_PLAN.get(data.topic, []):
        raise HTTPException(status_code=404, detail="This lesson is not part of the learning path")

    badges_before = achievement_service.unlocked_codes(achievement_service.stats(db, user))
    row = db.scalar(select(LessonProgress).where(
        LessonProgress.user_id == user.id, LessonProgress.subject == data.subject,
        LessonProgress.topic == data.topic, LessonProgress.lesson == data.lesson))
    if data.done and row is None:
        db.add(LessonProgress(user_id=user.id, subject=data.subject, topic=data.topic, lesson=data.lesson))
    elif not data.done and row is not None:
        db.delete(row)
    db.commit()
    return {"subject": data.subject, "topic": data.topic, "lesson": data.lesson, "done": data.done,
            "new_badges": new_badges(db, user, badges_before)}


def recommendations(latest: AssessmentAttempt, previous: AssessmentAttempt | None, path: list,
                    lang: str = "en") -> list:
    topics = latest.topic_results
    weakest = min(topics, key=lambda x: topics[x]["percent"])
    strongest = max(topics, key=lambda x: topics[x]["percent"])
    tips = []
    if topics[strongest]["percent"] > topics[weakest]["percent"]:   # only if there is a real difference
        tips.append(t("strongest", lang, topic=topic_name(strongest, lang), p=topics[strongest]["percent"]))
    if topics[weakest]["percent"] < 80:
        tips.append(t("weakest", lang, topic=topic_name(weakest, lang), p=topics[weakest]["percent"]))
    if previous:
        for topic, r in topics.items():
            old = previous.topic_results.get(topic, {}).get("percent")
            if old is not None and r["percent"] > old:
                tips.append(t("improving", lang, topic=topic_name(topic, lang), old=old, new=r["percent"]))
            elif old is not None and r["percent"] < old:
                tips.append(t("declining", lang, topic=topic_name(topic, lang), old=old, new=r["percent"]))
    started = [s for s in path if s["status"] != "strong" and 0 < s["progress"] < 100]
    if started:
        tips.append(t("keep_going", lang, p=started[0]["progress"], topic=started[0]["topic_label"]))
    hard = latest.difficulty_results.get("hard", {}).get("percent", 0)
    if hard < 50:
        tips.append(t("hard_practice", lang))
    return tips


def dashboard(db: Session, user: User, subject: str, lang: str = "en") -> dict:
    find_questions(subject)
    attempts = latest_attempts(db, user, subject)
    result = {"user": user.to_dict(), "subject": subject, "subject_name": subject_name(subject, lang),
              "subjects": subjects_list(lang), "student": None, "tests_taken": len(attempts), "latest": None,
              "achievements": achievement_service.achievements(db, user)}
    if user.student:
        result["student"] = {"name": f"{user.student.first_name} {user.student.last_name}",
                             "grade": user.student.grade, "school": user.student.school.name}
    if not attempts:
        return result

    latest = attempts[0]
    previous = attempts[1] if len(attempts) > 1 else None
    path = learning_path(latest.topic_results, done_lessons(db, user, subject), lang)
    all_lessons = [lesson for step in path for lesson in step["lessons"]]
    result.update({
        "latest": latest.to_dict(),
        "readiness": latest.readiness,
        "previous_readiness": previous.readiness if previous else None,
        "topics": latest.topic_results,
        "topic_labels": topic_labels(latest.topic_results, lang),
        "learning_path": path,
        "path_progress": round(sum(l["done"] for l in all_lessons) * 100 / len(all_lessons)) if all_lessons else 0,
        "next_activity": next_activity(path, subject, lang),
        "recommendations": recommendations(latest, previous, path, lang),
        "history": [{"date": a.created_at.strftime("%d.%m"), "score": a.score, "readiness": a.readiness,
                     "mode": a.mode} for a in reversed(attempts)],
    })
    return result


def overview(db: Session, user: User, lang: str = "en") -> list:
    """Profile page: the latest result of the user in every subject."""
    rows = []
    for subject in QUESTIONS:
        attempts = latest_attempts(db, user, subject, limit=2)
        latest = attempts[0] if attempts else None
        rows.append({
            "subject": subject,
            "name": subject_name(subject, lang),
            "tests": len(latest_attempts(db, user, subject, limit=1000)),
            "readiness": latest.readiness if latest else None,
            "previous": attempts[1].readiness if len(attempts) > 1 else None,
            "score": latest.score if latest else None,
            "date": latest.created_at.strftime("%d.%m.%Y") if latest else None,
        })
    return rows
