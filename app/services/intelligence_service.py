"""APEX Intelligence: tests (diagnostic + adaptive), Olympiad Readiness Score, learning path and progress."""
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AssessmentAttempt, LessonProgress, User
from app.question_bank import QUESTIONS, STUDY_PLAN
from app.schemas.intelligence import AdaptiveStep, AssessmentSubmit, LessonDone

DIFFICULTY_NAMES = {1: "easy", 2: "medium", 3: "hard"}
ADAPTIVE_LENGTH = 8      # questions in an adaptive test (or fewer if the subject has fewer)
START_LEVEL = 2          # adaptive test starts with a medium question


def find_questions(subject: str) -> list:
    if subject not in QUESTIONS:
        raise HTTPException(status_code=404, detail=f"No test for subject '{subject}'")
    return QUESTIONS[subject]


def public_question(q: dict) -> dict:
    """A question WITHOUT the answer (answers never leave the server)."""
    return {"id": q["id"], "topic": q["topic"], "difficulty": q["difficulty"],
            "text": q["text"], "options": q.get("options")}


# ---------- 1. Diagnostic test (all questions) ----------

def get_test(subject: str) -> dict:
    return {"subject": subject, "questions": [public_question(q) for q in find_questions(subject)]}


def is_correct(question: dict, given: str) -> bool:
    given = (given or "").strip()
    if question.get("options"):
        return given.lower() == question["answer"].lower()
    try:  # numerical answer: "10", "10.0" and "10,0" are all correct
        return abs(float(given.replace(",", ".")) - float(question["answer"])) < 1e-6
    except ValueError:
        return False


# ---------- 2. Adaptive test (one question at a time) ----------

def adaptive_step(data: AdaptiveStep) -> dict:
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
              "needs_practice": needs_practice, "done": len(asked) >= length, "question": None}
    if result["done"]:
        return result

    left = [q for q in bank if q["id"] not in asked]
    # closest difficulty first, then the topic asked least, then the order in the bank
    best = min(left, key=lambda q: (abs(q["difficulty"] - level), topic_count.get(q["topic"], 0),
                                    bank.index(q)))
    result["question"] = public_question(best)
    return result


# ---------- 3. Grading and saving ----------

def add_result(table: dict, key: str, correct: bool):
    row = table.setdefault(key, {"correct": 0, "total": 0, "percent": 0})
    row["total"] += 1
    row["correct"] += int(correct)
    row["percent"] = round(row["correct"] * 100 / row["total"])


def submit_test(db: Session, data: AssessmentSubmit, user: User) -> dict:
    bank = find_questions(data.subject)
    if data.question_ids:   # adaptive test: grade only the questions that were asked
        unknown = set(data.question_ids) - {q["id"] for q in bank}
        if unknown:
            raise HTTPException(status_code=400, detail=f"Unknown question ids: {', '.join(sorted(unknown))}")
        questions = [q for q in bank if q["id"] in data.question_ids]
    else:
        questions = bank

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
        review.append({"id": q["id"], "topic": q["topic"], "difficulty": DIFFICULTY_NAMES[q["difficulty"]],
                       "text": q["text"], "your_answer": given, "correct_answer": q["answer"],
                       "is_correct": correct, "explanation": None if correct else q["explanation"]})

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
    result["incorrect"] = len(questions) - correct_count
    result["review"] = review
    result["weak_topics"] = [t for t, r in topics.items() if r["percent"] < 50]
    result["previous_readiness"] = previous[0].readiness if previous else None
    result["next_steps"] = next_steps(topics, data.subject)
    return result


def next_steps(topics: dict, subject: str) -> list:
    weak = sorted((t for t, r in topics.items() if r["percent"] < 80), key=lambda t: topics[t]["percent"])
    steps = [f"Study '{STUDY_PLAN[t][0]}' ({t}) in My Learning Path." for t in weak[:2] if t in STUDY_PLAN]
    if weak:
        steps.append(f"Ask the AI Tutor in Practice mode for {weak[0]} problems.")
    steps.append(f"Retake the {subject} test to update your Readiness Score.")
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


def learning_path(topics: dict, done: set) -> list:
    """Weakest topics first. Each topic becomes one week of the plan."""
    path = []
    for week, (topic, r) in enumerate(sorted(topics.items(), key=lambda item: item[1]["percent"]), start=1):
        if r["percent"] < 50:
            status = "focus"
        elif r["percent"] < 80:
            status = "review"
        else:
            status = "strong"
        lessons = [{"name": name, "done": (topic, name) in done} for name in STUDY_PLAN.get(topic, [])]
        finished = sum(lesson["done"] for lesson in lessons)
        path.append({"week": week, "topic": topic, "percent": r["percent"], "status": status,
                     "lessons": lessons, "progress": round(finished * 100 / len(lessons)) if lessons else 100})
    return path


def next_activity(path: list, subject: str) -> dict:
    """The first unfinished lesson of a topic that still needs work."""
    for step in path:
        if step["status"] == "strong":
            continue
        for lesson in step["lessons"]:
            if not lesson["done"]:
                return {"type": "lesson", "topic": step["topic"], "lesson": lesson["name"],
                        "text": f"Study '{lesson['name']}' ({step['topic']}, week {step['week']})."}
    return {"type": "test", "topic": None, "lesson": None,
            "text": f"All weak-topic lessons are done. Take the {subject} adaptive test to update your plan."}


def set_lesson(db: Session, user: User, data: LessonDone) -> dict:
    topics = {q["topic"] for q in find_questions(data.subject)}
    if data.topic not in topics or data.lesson not in STUDY_PLAN.get(data.topic, []):
        raise HTTPException(status_code=404, detail="This lesson is not part of the learning path")

    row = db.scalar(select(LessonProgress).where(
        LessonProgress.user_id == user.id, LessonProgress.subject == data.subject,
        LessonProgress.topic == data.topic, LessonProgress.lesson == data.lesson))
    if data.done and row is None:
        db.add(LessonProgress(user_id=user.id, subject=data.subject, topic=data.topic, lesson=data.lesson))
    elif not data.done and row is not None:
        db.delete(row)
    db.commit()
    return {"subject": data.subject, "topic": data.topic, "lesson": data.lesson, "done": data.done}


def recommendations(latest: AssessmentAttempt, previous: AssessmentAttempt | None, path: list) -> list:
    topics = latest.topic_results
    weakest = min(topics, key=lambda t: topics[t]["percent"])
    strongest = max(topics, key=lambda t: topics[t]["percent"])
    tips = [f"Your strongest topic is {strongest} ({topics[strongest]['percent']}%)."]
    if topics[weakest]["percent"] < 80:
        tips.append(f"{weakest} needs the most practice ({topics[weakest]['percent']}%).")
    if previous:
        for topic, r in topics.items():
            old = previous.topic_results.get(topic, {}).get("percent")
            if old is not None and r["percent"] > old:
                tips.append(f"{topic} is improving: {old}% → {r['percent']}%.")
            elif old is not None and r["percent"] < old:
                tips.append(f"{topic} went down: {old}% → {r['percent']}%. Review it again.")
    started = [s for s in path if s["status"] != "strong" and 0 < s["progress"] < 100]
    if started:
        tips.append(f"You finished {started[0]['progress']}% of the {started[0]['topic']} lessons — keep going!")
    hard = latest.difficulty_results.get("hard", {}).get("percent", 0)
    if hard < 50:
        tips.append("Olympiad tasks are hard: practise difficult problems with the AI Tutor in Practice mode.")
    return tips


def dashboard(db: Session, user: User, subject: str) -> dict:
    find_questions(subject)
    attempts = latest_attempts(db, user, subject)
    result = {"user": user.to_dict(), "subject": subject, "subjects": list(QUESTIONS),
              "student": None, "tests_taken": len(attempts), "latest": None}
    if user.student:
        result["student"] = {"name": f"{user.student.first_name} {user.student.last_name}", "grade": user.student.grade,
                             "school": user.student.school.name}
    if not attempts:
        return result

    latest = attempts[0]
    previous = attempts[1] if len(attempts) > 1 else None
    path = learning_path(latest.topic_results, done_lessons(db, user, subject))
    all_lessons = [lesson for step in path for lesson in step["lessons"]]
    result.update({
        "latest": latest.to_dict(),
        "readiness": latest.readiness,
        "previous_readiness": previous.readiness if previous else None,
        "topics": latest.topic_results,
        "strongest": max(latest.topic_results, key=lambda t: latest.topic_results[t]["percent"]),
        "weakest": min(latest.topic_results, key=lambda t: latest.topic_results[t]["percent"]),
        "learning_path": path,
        "path_progress": round(sum(l["done"] for l in all_lessons) * 100 / len(all_lessons)) if all_lessons else 0,
        "next_activity": next_activity(path, subject),
        "recommendations": recommendations(latest, previous, path),
        "history": [{"date": a.created_at.strftime("%d.%m"), "score": a.score, "readiness": a.readiness,
                     "mode": a.mode} for a in reversed(attempts)],
    })
    return result
