"""Database connection (PostgreSQL + SQLAlchemy).

The connection string comes from the DATABASE_URL environment variable,
which is read from the .env file.
"""
import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv()  # reads the .env file

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not set. Create a .env file (see .env.example).")

# Hosting services (for example Render) give the address as "postgres://..." or "postgresql://...".
# SQLAlchemy needs to know which driver to use, so we change it to "postgresql+psycopg://".
for prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(prefix):
        DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len(prefix):]

# pool_pre_ping checks the connection before using it (cloud databases close idle connections)
engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


class Base(DeclarativeBase):
    """Parent class for all database models."""


def get_db():
    """Gives each request its own database session and closes it afterwards."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
