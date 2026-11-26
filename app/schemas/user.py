from enum import Enum

from pydantic import BaseModel, EmailStr, Field, field_validator


class Role(str, Enum):
    user = "user"    # regular user: can view public data and submit appeals
    jury = "jury"    # can enter and correct scores (by anonymous code)
    admin = "admin"  # organizer: can do everything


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
