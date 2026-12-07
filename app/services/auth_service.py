"""Registration, login and user management."""
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import School, Student, User
from app.schemas.user import PasswordChange, ProfileUpdate, RoleUpdate, UserLinks, UserLogin, UserRegister
from app.security import create_access_token, hash_password, verify_password


def register_user(db: Session, data: UserRegister) -> dict:
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="A user with this email already exists")

    # New users always get the "user" role. Only an admin can give other roles.
    user = User(email=email, full_name=data.full_name,
                hashed_password=hash_password(data.password), role="user")
    db.add(user)
    db.commit()
    db.refresh(user)
    return user.to_dict()


def login_user(db: Session, data: UserLogin) -> dict:
    user = db.scalar(select(User).where(User.email == data.email.lower()))

    # Same message for "no such email" and "wrong password",
    # so nobody can find out which emails are registered.
    if user is None or not verify_password(data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect email or password",
                            headers={"WWW-Authenticate": "Bearer"})

    token = create_access_token(user.id, user.role)
    return {"access_token": token, "token_type": "bearer", "user": user.to_dict()}


def update_profile(db: Session, user: User, data: ProfileUpdate) -> dict:
    """A user changes their own name (email and role cannot be changed here)."""
    user.full_name = data.full_name.strip()
    db.commit()
    return user.to_dict()


def change_password(db: Session, user: User, data: PasswordChange) -> dict:
    """The current password must be correct; the new one is hashed before saving."""
    if not verify_password(data.current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="The current password is not correct")
    if data.current_password == data.new_password:
        raise HTTPException(status_code=400, detail="The new password must be different")
    user.hashed_password = hash_password(data.new_password)
    db.commit()
    return {"message": "Password changed"}


def get_users(db: Session) -> list:
    return [user.to_dict() for user in db.scalars(select(User).order_by(User.id))]


def change_role(db: Session, user_id: int, data: RoleUpdate, current_user: User) -> dict:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail=f"User with id {user_id} not found")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot change your own role")
    user.role = data.role.value
    db.commit()
    return user.to_dict()


def update_links(db: Session, user_id: int, data: UserLinks) -> dict:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail=f"User with id {user_id} not found")

    if data.student_id is not None:
        if data.student_id == 0:
            user.student_id = None
        else:
            if db.get(Student, data.student_id) is None:
                raise HTTPException(status_code=404, detail=f"Student with id {data.student_id} not found")
            owner = db.scalar(select(User).where(User.student_id == data.student_id, User.id != user.id))
            if owner:
                raise HTTPException(status_code=409, detail="This student is already linked to another account")
            user.student_id = data.student_id

    if data.school_id is not None:
        if data.school_id == 0:
            user.school_id = None
        else:
            if db.get(School, data.school_id) is None:
                raise HTTPException(status_code=404, detail=f"School with id {data.school_id} not found")
            user.school_id = data.school_id

    db.commit()
    return user.to_dict()


def create_default_users(db: Session):
    """Creates the demo admin and jury accounts if they do not exist yet."""
    defaults = [
        ("admin@apex.tj", "APEX Administrator", "Admin12345", "admin"),
        ("jury@apex.tj", "Olympiad Jury", "Jury12345", "jury"),
        ("user@apex.tj", "Regular User", "User12345", "user"),
        ("teacher@apex.tj", "School Teacher", "Teacher12345", "teacher"),
    ]
    for email, name, password, role in defaults:
        if db.scalar(select(User).where(User.email == email)) is None:
            db.add(User(email=email, full_name=name,
                        hashed_password=hash_password(password), role=role))
    db.commit()
