"""Reusable dependencies: who is the current user, and is he allowed to do this?"""
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User
from app.security import decode_access_token

# Reads the "Authorization: Bearer <token>" header.
# auto_error=False lets us return our own 401 message.
bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
                     db: Session = Depends(get_db)) -> User:
    """Returns the logged-in user, or raises 401 if the token is missing or invalid."""
    if credentials is None:
        raise HTTPException(status_code=401, detail="Not authenticated. Please log in.",
                            headers={"WWW-Authenticate": "Bearer"})

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired. Please log in again.",
                            headers={"WWW-Authenticate": "Bearer"})
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid token",
                            headers={"WWW-Authenticate": "Bearer"})

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="User no longer exists",
                            headers={"WWW-Authenticate": "Bearer"})
    return user


def require_roles(*roles: str):
    """Creates a dependency that allows only users with one of these roles.

    Example: Depends(require_roles("admin")) or Depends(require_roles("admin", "jury"))
    """
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403,
                                detail=f"Access denied. This action needs role: {', '.join(roles)}")
        return user
    return checker


# Short names used in the routers
admin_only = require_roles("admin")
jury_or_admin = require_roles("jury", "admin")
teacher_or_admin = require_roles("teacher", "admin")
