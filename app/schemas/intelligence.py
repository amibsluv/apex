from typing import Literal

from pydantic import BaseModel, Field


class AssessmentSubmit(BaseModel):
    subject: str = Field(examples=["Mathematics"])
    answers: dict[str, str] = Field(examples=[{"m1": "6", "m4": "180°"}])  # question id -> answer
    time_spent: int = Field(default=0, ge=0, le=36000)                       # seconds
    mode: Literal["diagnostic", "adaptive"] = "diagnostic"
    # adaptive test: only the questions that were actually asked are graded
    question_ids: list[str] | None = Field(default=None, max_length=50)


class AdaptiveAnswer(BaseModel):
    id: str
    answer: str = Field(default="", max_length=50)


class AdaptiveStep(BaseModel):
    subject: str = Field(examples=["Mathematics"])
    answers: list[AdaptiveAnswer] = Field(default=[], max_length=50)  # answers so far, in order


class ChatMessage(BaseModel):
    role: Literal["student", "ai"]
    text: str = Field(max_length=8000)


class TutorRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000, examples=["I don't understand quadratic equations"])
    subject: str = Field(default="Mathematics", max_length=50)
    grade: int | None = Field(default=None, ge=5, le=11)   # empty = grade of the linked student, or 9
    language: Literal["en", "ru", "tg"] = "en"
    mode: Literal["explain", "practice", "hint"] = "explain"
    conversation_id: int | None = None                    # empty = start a new saved conversation


class LessonDone(BaseModel):
    subject: str = Field(examples=["Mathematics"])
    topic: str = Field(examples=["Geometry"])
    lesson: str = Field(examples=["Pythagorean theorem"])
    done: bool = True
