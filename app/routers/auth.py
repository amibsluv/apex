from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.dependencies import admin_only, get_current_user
from app.models import User
from app.schemas.user import PasswordChange, ProfileUpdate, RoleUpdate, UserLinks, UserLogin, UserRegister
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post("/register", status_code=201)
def register(data: UserRegister, db: Session = Depends(get_db)):
    return auth_service.register_user(db, data)


@router.post("/login")
def login(data: UserLogin, db: Session = Depends(get_db)):
    return auth_service.login_user(db, data)


@router.get("/me")
def me(current_user: User = Depends(get_current_user)):
    return current_user.to_dict()


# Profile: every logged-in user can change their own name and password
@router.patch("/me")
def update_me(data: ProfileUpdate, db: Session = Depends(get_db),
              current_user: User = Depends(get_current_user)):
    return auth_service.update_profile(db, current_user, data)


@router.post("/me/password")
def change_my_password(data: PasswordChange, db: Session = Depends(get_db),
                       current_user: User = Depends(get_current_user)):
    return auth_service.change_password(db, current_user, data)


@router.get("/users")
def list_users(db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    return auth_service.get_users(db)


@router.patch("/users/{user_id}/role")
def change_role(user_id: int, data: RoleUpdate, db: Session = Depends(get_db),
                admin: User = Depends(admin_only)):
    return auth_service.change_role(db, user_id, data, admin)


@router.patch("/users/{user_id}/links")
def update_links(user_id: int, data: UserLinks, db: Session = Depends(get_db),
                 admin: User = Depends(admin_only)):
    return auth_service.update_links(db, user_id, data)
