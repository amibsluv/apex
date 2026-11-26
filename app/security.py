"""Password hashing and JWT tokens."""
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY is not set. Add it to the .env file (see .env.example).")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

PASSWORD_ITERATIONS = 600_000  # many rounds make guessing passwords very slow


# ---------- Passwords ----------

def hash_password(password: str) -> str:
    """Turns a password into a secure hash. The real password is never stored.

    Format: pbkdf2_sha256$<iterations>$<salt>$<hash>
    The random salt makes the same password produce a different hash for every user.
    """
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), PASSWORD_ITERATIONS)
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, hashed: str) -> bool:
    """Hashes the given password the same way and compares it with the stored hash."""
    try:
        _, iterations, salt, stored_hash = hashed.split("$")
    except ValueError:
        return False
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(iterations))
    return hmac.compare_digest(digest.hex(), stored_hash)  # safe comparison


# ---------- JWT tokens ----------

def create_access_token(user_id: int, role: str) -> str:
    """Creates a signed token that says who the user is and when the token expires."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user_id),  # "subject": the user id
        "role": role,
        "exp": expire,        # expiry time
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Checks the signature and expiry. Raises jwt.PyJWTError if the token is not valid."""
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
