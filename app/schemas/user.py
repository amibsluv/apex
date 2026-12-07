from enum import Enum

from pydantic import BaseModel, EmailStr, Field, field_validator


class Role(str, Enum):
    user = "user"    # regular user: can view public data and submit appeals
    jury = "jury"    # can enter and correct scores (by anonymous code)
    admin = "admin"  # organizer: can do everything
    teacher = "teacher"  # sees APEX Intelligence analytics of the students of one school


class UserRegister(BaseModel):
    email: EmailStr = Field(examples=["student@example.com"])
    full_name: str = Field(min_length=2, max_length=100, examples=["Farrukh Rahimov"])
    password: str = Field(min_length=8, max_length=72, examples=["StrongPass1"])

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        if not any(ch.isdigit() for ch in value) or not any(ch.isalpha() for ch in value):
            raise ValueError("password must contain at least one letter and one number")
        return value


class UserLogin(BaseModel):
    email: EmailStr = Field(examples=["admin@apex.tj"])
    password: str = Field(min_length=1, examples=["Admin12345"])


class RoleUpdate(BaseModel):
    role: Role


class UserLinks(BaseModel):
    """Admin connects an account to an olympiad student (student) or to a school (teacher).
    Send 0 to remove a link."""
    student_id: int | None = Field(default=None, ge=0, examples=[1])
    school_id: int | None = Field(default=None, ge=0, examples=[1])


class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=100, examples=["Amina Nazarova"])


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, examples=["User12345"])
    new_password: str = Field(min_length=8, max_length=72, examples=["NewPass123"])

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
            raise ValueError("password must contain at least one letter and one number")
        return value
