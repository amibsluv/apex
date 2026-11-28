"""AI Tutor (Google Gemini) with saved conversations."""
import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Conversation, Message, User
from app.schemas.intelligence import TutorRequest
from app.services import achievement_service
from app.services.intelligence_service import latest_attempts

MODE_RULES = {
    "explain": "Explain the topic in simple language, step by step, with one worked example. "
               "End with one similar practice problem for the student.",
    "practice": "Give the student ONE practice problem at a time that fits their level. When the student answers, "
                "check it, say if it is correct, explain any mistake, then give the next problem.",
    "hint": "Do NOT give the full solution at once. Give only one small hint at a time. "
            "Give the full solution only if the student asks for it after several hints.",
}
LANGUAGES = {"en": "English", "ru": "Russian", "tg": "Tajik"}
HISTORY_LIMIT = 20   # how many earlier messages the AI sees


# ---------- Conversations (each user sees only their own) ----------

def find_conversation(db: Session, conversation_id: int, user: User) -> Conversation:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None:
        raise HTTPException(status_code=404, detail=f"Conversation with id {conversation_id} not found")
    if conversation.user_id != user.id:
        raise HTTPException(status_code=403, detail="You can only open your own conversations")
    return conversation


def get_conversations(db: Session, user: User) -> list:
    query = select(Conversation).where(Conversation.user_id == user.id).order_by(Conversation.updated_at.desc())
    return [c.to_dict() for c in db.scalars(query)]


def get_conversation(db: Session, conversation_id: int, user: User) -> dict:
    conversation = find_conversation(db, conversation_id, user)
    result = conversation.to_dict()
    result["messages"] = [m.to_dict() for m in conversation.messages]
    return result


def delete_conversation(db: Session, conversation_id: int, user: User):
    db.delete(find_conversation(db, conversation_id, user))
    db.commit()


# ---------- Prompt ----------

def student_grade(user: User, data: TutorRequest) -> int:
    if data.grade:
        return data.grade
    return user.student.grade if user.student else 9


def tutor_prompt(db: Session, user: User, data: TutorRequest, grade: int) -> str:
    weak = ""
    attempts = latest_attempts(db, user, data.subject, limit=1)
    if attempts:
        weak_topics = [t for t, r in attempts[0].topic_results.items() if r["percent"] < 50]
        if weak_topics:
            weak = f" The student's latest test shows weak topics: {', '.join(weak_topics)}."
    return (f"You are APEX Tutor, a friendly teacher helping a grade {grade} student in Tajikistan "
            f"prepare for the {data.subject} olympiad.{weak} "
            f"Always answer in {LANGUAGES[data.language]}. Adapt explanations to grade {grade}. "
            f"{MODE_RULES[data.mode]} Explain why each step is needed. "
            "Only discuss school subjects. If you are not sure about a fact, say so honestly instead of guessing. "
            "Keep answers short and clear. Write formulas in plain text.")


# ---------- Gemini API ----------

def call_gemini(model: str, api_key: str, body: dict) -> dict:
    request = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key})
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.loads(response.read())


def ask_gemini(system_text: str, contents: list) -> str:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI Tutor is not set up yet: add GEMINI_API_KEY to the .env file")
    # GEMINI_MODEL can list several models separated by commas: if one is busy, the next one is tried
    models = [m.strip() for m in os.getenv("GEMINI_MODEL", "gemini-2.5-flash").split(",") if m.strip()]
    body = {"system_instruction": {"parts": [{"text": system_text}]}, "contents": contents,
            "generationConfig": {"temperature": 0.4, "maxOutputTokens": 2048}}

    reason = "unknown error"
    for attempt in range(3):
        model = models[attempt % len(models)]
        try:
            answer = call_gemini(model, api_key, body)
            parts = answer.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            text = "".join(part.get("text", "") for part in parts).strip()
            if text:
                return text
            reason = "empty answer"
        except urllib.error.HTTPError as error:
            try:
                reason = json.loads(error.read())["error"]["message"]
            except Exception:
                reason = f"HTTP {error.code}"
            if error.code not in (429, 500, 503, 504):   # wrong key / wrong model: retrying will not help
                raise HTTPException(status_code=502, detail=f"Gemini API error ({model}): {reason}")
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            reason = str(getattr(error, "reason", error))
        time.sleep(2 * (attempt + 1))   # wait 2s, 4s before trying again
    raise HTTPException(status_code=504,
                        detail=f"Gemini is busy or not reachable right now ({reason}). Please try again in a minute.")


# ---------- Ask ----------

def ask_tutor(db: Session, user: User, data: TutorRequest) -> dict:
    conversation = find_conversation(db, data.conversation_id, user) if data.conversation_id else None

    # The conversation so far comes from the database (so the AI remembers the context)
    history = conversation.messages[-HISTORY_LIMIT:] if conversation else []
    contents = [{"role": "model" if m.role == "ai" else "user", "parts": [{"text": m.text}]} for m in history]
    contents.append({"role": "user", "parts": [{"text": data.message}]})

    grade = student_grade(user, data)
    reply = ask_gemini(tutor_prompt(db, user, data, grade), contents)
    badges_before = achievement_service.unlocked_codes(achievement_service.stats(db, user))

    # Save only after a successful answer, so there are no half-empty chats
    if conversation is None:
        title = data.message if len(data.message) <= 60 else data.message[:57] + "..."
        conversation = Conversation(user_id=user.id, title=title, subject=data.subject)
        db.add(conversation)
        db.flush()   # gives the new conversation its id
    db.add(Message(conversation_id=conversation.id, role="student", text=data.message))
    db.add(Message(conversation_id=conversation.id, role="ai", text=reply))
    conversation.updated_at = datetime.now()
    db.commit()
    badges_after = achievement_service.unlocked_codes(achievement_service.stats(db, user))
    return {"reply": reply, "conversation_id": conversation.id, "title": conversation.title,
            "mode": data.mode, "language": data.language, "grade": grade,
            "new_badges": sorted(badges_after - badges_before)}
