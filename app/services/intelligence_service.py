"""APEX Intelligence: diagnostic test, Olympiad Readiness Score, learning path and AI tutor."""
import json
import os
import urllib.error
import urllib.request

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AssessmentAttempt, User
from app.question_bank import QUESTIONS, STUDY_PLAN
from app.schemas.intelligence import AssessmentSubmit, TutorRequest

DIFFICULTY_NAMES = {1: "easy", 2: "medium", 3: "hard"}


def find_questions(subject: str) -> list:
    if subject not in QUESTIONS:
        raise HTTPException(status_code=404, detail=f"No diagnostic test for subject '{subject}'")
    return QUESTIONS[subject]


# ---------- 1. Smart Assessment ----------

def get_test(subject: str) -> dict:
    """Questions WITHOUT the answers (the answers stay on the server)."""
    questions = []
    for q in find_questions(subject):
        questions.append({"id": q["id"], "topic": q["topic"], "difficulty": q["difficulty"],
                          "text": q["text"], "options": q.get("options")})
    return {"subject": subject, "questions": questions}


def is_correct(question: dict, given: str) -> bool:
    given = (given or "").strip()
    if question.get("options"):
        return given.lower() == question["answer"].lower()
    try:  # numerical answer: "10", "10.0" and "10,0" are all correct
        return abs(float(given.replace(",", ".")) - float(question["answer"])) < 1e-6
    except ValueError:
        return False


def add_result(table: dict, key: str, correct: bool):
    row = table.setdefault(key, {"correct": 0, "total": 0, "percent": 0})
    row["total"] += 1
    row["correct"] += int(correct)
    row["percent"] = round(row["correct"] * 100 / row["total"])


def submit_test(db: Session, data: AssessmentSubmit, user: User) -> dict:
    questions = find_questions(data.subject)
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
        review.append({"id": q["id"], "topic": q["topic"], "text": q["text"], "your_answer": given,
                       "correct_answer": q["answer"], "is_correct": correct,
                       "explanation": None if correct else q["explanation"]})

    score = round(points * 100 / max_points, 1)
    previous = latest_attempts(db, user, data.subject, limit=2)
    parts = readiness_parts(score, topics, difficulties, previous)
    readiness = round(sum(parts[name]["value"] * parts[name]["weight"] for name in parts))

    attempt = AssessmentAttempt(user_id=user.id, subject=data.subject, score=score,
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
    return result


# ---------- 2. Olympiad Readiness Score ----------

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


# ---------- 3. My Learning Path + recommendations ----------

def learning_path(topics: dict) -> list:
    """Weakest topics first. Each topic becomes one week of the plan."""
    path = []
    for week, (topic, r) in enumerate(sorted(topics.items(), key=lambda item: item[1]["percent"]), start=1):
        if r["percent"] < 50:
            status = "focus"
        elif r["percent"] < 80:
            status = "review"
        else:
            status = "strong"
        path.append({"week": week, "topic": topic, "percent": r["percent"], "status": status,
                     "lessons": STUDY_PLAN.get(topic, [])})
    return path


def recommendations(latest: AssessmentAttempt, previous: AssessmentAttempt | None) -> list:
    topics = latest.topic_results
    weakest = min(topics, key=lambda t: topics[t]["percent"])
    strongest = max(topics, key=lambda t: topics[t]["percent"])
    tips = [f"Your strongest topic is {strongest} ({topics[strongest]['percent']}%)."]
    if topics[weakest]["percent"] < 80:
        tips.append(f"{weakest} needs the most practice ({topics[weakest]['percent']}%). "
                    f"Start with: {STUDY_PLAN.get(weakest, ['basics'])[0]}.")
    if previous:
        for topic, r in topics.items():
            old = previous.topic_results.get(topic, {}).get("percent")
            if old is not None and r["percent"] > old:
                tips.append(f"{topic} is improving: {old}% → {r['percent']}%.")
            elif old is not None and r["percent"] < old:
                tips.append(f"{topic} went down: {old}% → {r['percent']}%. Review it again.")
    hard = latest.difficulty_results.get("hard", {}).get("percent", 0)
    if hard < 50:
        tips.append("Olympiad tasks are hard: practise more difficult problems with the AI Tutor in Practice mode.")
    tips.append("Take the diagnostic test again after studying to update your Readiness Score.")
    return tips


def dashboard(db: Session, user: User, subject: str) -> dict:
    find_questions(subject)
    attempts = latest_attempts(db, user, subject)
    result = {"user": user.to_dict(), "subject": subject, "subjects": list(QUESTIONS),
              "tests_taken": len(attempts), "latest": None}
    if not attempts:
        return result

    latest = attempts[0]
    previous = attempts[1] if len(attempts) > 1 else None
    result.update({
        "latest": latest.to_dict(),
        "readiness": latest.readiness,
        "previous_readiness": previous.readiness if previous else None,
        "topics": latest.topic_results,
        "learning_path": learning_path(latest.topic_results),
        "recommendations": recommendations(latest, previous),
        "history": [{"date": a.created_at.strftime("%d.%m %H:%M"), "score": a.score, "readiness": a.readiness}
                    for a in reversed(attempts)],
    })
    return result


# ---------- 4. AI Tutor (Google Gemini) ----------

MODE_RULES = {
    "explain": "Explain the topic in simple language, step by step, with one worked example. "
               "End with one similar practice problem for the student.",
    "practice": "Give the student ONE practice problem at a time that fits their level. When the student answers, "
                "check it, say if it is correct, explain any mistake, then give the next problem.",
    "hint": "Do NOT give the full solution at once. Give only one small hint at a time. "
            "Give the full solution only if the student asks for it after several hints.",
}
LANGUAGES = {"en": "English", "ru": "Russian", "tg": "Tajik"}


def tutor_prompt(db: Session, user: User, data: TutorRequest) -> str:
    weak = ""
    attempts = latest_attempts(db, user, data.subject, limit=1)
    if attempts:
        weak_topics = [t for t, r in attempts[0].topic_results.items() if r["percent"] < 50]
        if weak_topics:
            weak = f" The student's latest diagnostic test shows weak topics: {', '.join(weak_topics)}."
    return (f"You are APEX Tutor, a friendly teacher helping a grade {data.grade} student in Tajikistan "
            f"prepare for the {data.subject} olympiad.{weak} "
            f"Always answer in {LANGUAGES[data.language]}. Adapt explanations to grade {data.grade}. "
            f"{MODE_RULES[data.mode]} Explain why each step is needed. "
            "Only discuss school subjects. If you are not sure about a fact, say so honestly instead of guessing. "
            "Keep answers short and clear. Write formulas in plain text.")


def ask_tutor(db: Session, user: User, data: TutorRequest) -> dict:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI Tutor is not set up yet: add GEMINI_API_KEY to the .env file")
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

    # The conversation so far (so the AI remembers the context) + the new message
    contents = [{"role": "model" if m.role == "ai" else "user", "parts": [{"text": m.text}]}
                for m in data.history[-20:]]
    contents.append({"role": "user", "parts": [{"text": data.message}]})
    body = {"system_instruction": {"parts": [{"text": tutor_prompt(db, user, data)}]},
            "contents": contents,
            "generationConfig": {"temperature": 0.4, "maxOutputTokens": 2048}}

    request = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            answer = json.loads(response.read())
    except urllib.error.HTTPError as error:
        try:
            reason = json.loads(error.read())["error"]["message"]
        except Exception:
            reason = f"HTTP {error.code}"
        raise HTTPException(status_code=502, detail=f"Gemini API error: {reason}")
    except (urllib.error.URLError, TimeoutError):
        raise HTTPException(status_code=504, detail="Could not reach the Gemini API. Check your internet and try again.")

    try:
        parts = answer["candidates"][0]["content"]["parts"]
        text = "".join(part.get("text", "") for part in parts).strip()
    except (KeyError, IndexError):
        text = ""
    if not text:
        raise HTTPException(status_code=502, detail="The AI did not return an answer. Please rephrase your question.")
    return {"reply": text, "mode": data.mode, "language": data.language}
