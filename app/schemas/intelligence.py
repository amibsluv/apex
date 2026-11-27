from typing import Literal

from pydantic import BaseModel, Field


class AssessmentSubmit(BaseModel):
    subject: str = Field(examples=["Mathematics"])
    answers: dict[str, str] = Field(examples=[{"m1": "6", "m4": "180°"}])  # question id -> answer
    time_spent: int = Field(default=0, ge=0, le=36000)                       # seconds


class ChatMessage(BaseModel):
    role: Literal["student", "ai"]
    text: str = Field(max_length=8000)


class TutorRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000, examples=["I don't understand quadratic equations"])
    subject: str = Field(default="Mathematics", max_length=50)
    grade: int = Field(default=9, ge=5, le=11)
    language: Literal["en", "ru", "tg"] = "en"
    mode: Literal["explain", "practice", "hint"] = "explain"
    history: list[ChatMessage] = Field(default=[], max_length=40)
