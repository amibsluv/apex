from fastapi import Depends, FastAPI
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.routers import appeals, auth, intelligence, olympiads, participants, schools, students, subjects
from app.dependencies import admin_only
from app.demo_intelligence import setup_demo_intelligence
from app.seed import ensure_subjects, load_demo_data, seed_if_empty
from app.services.auth_service import create_default_users

app = FastAPI(
    title="APEX - Academic Platform for EXcellence",
    description="REST API for the National School Olympiad of Tajikistan: "
                "registration, 4 rounds with anonymous scoring, appeals and results. "
                "Data is stored in PostgreSQL. Log in with POST /auth/login, then click Authorize and paste the token.",
)

app.include_router(auth.router)
app.include_router(schools.router)
app.include_router(students.router)
app.include_router(subjects.router)
app.include_router(olympiads.router)
app.include_router(participants.router)
app.include_router(appeals.router)
app.include_router(intelligence.router)

# The website (HTML, CSS, JS) is served from the "web" folder at /web
app.mount("/web", StaticFiles(directory="web", html=True), name="web")


@app.on_event("startup")
def add_demo_data():
    # Demo data is added only if the database is empty,
    # so your own data stays after restarting the server.
    with SessionLocal() as db:
        seed_if_empty(db)
        ensure_subjects(db)            # adds new subjects to older databases
        create_default_users(db)       # demo admin, jury, teacher and user accounts
        setup_demo_intelligence(db)    # demo student accounts with real test results


# Opening the main address shows the website
@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse(url="/web/")


@app.get("/api/hello", tags=["Info"])
def hello():
    return {"message": "Welcome to APEX", "docs": "/docs"}


@app.post("/api/demo/reset", tags=["Info"], dependencies=[Depends(admin_only)])
def reset_demo_data(db: Session = Depends(get_db)):
    load_demo_data(db)
    setup_demo_intelligence(db)
    return {"message": "Demo data has been reloaded"}
