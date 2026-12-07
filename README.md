# APEX - Academic Platform for EXcellence

🌐 **Live application:** https://apex-r5sq.onrender.com  (website: `/web/`, API docs: `/docs`)
> The free Render server sleeps after 15 minutes without visitors — the first page load can take about a minute.

Full-stack platform for the **National School Olympiad of Tajikistan**: FastAPI + PostgreSQL backend,
HTML/CSS/JavaScript frontend, JWT login with roles, and **APEX Intelligence** (adaptive tests in
**7 subjects**, Olympiad Readiness Score, learning path, AI tutor, achievements, teacher analytics).
The whole website works in **Tajik, Russian and English** (switch TJ / RU / EN in the top bar).
The rules follow the official regulations of the Ministry of Education and Science of Tajikistan (2022).

## What it does
- Schools register their students (grades 5-11) for olympiad subjects.
- Every participant gets an **anonymous code** (for example `MATH-2026-0013`), so the jury scores fairly without seeing names.
- The olympiad has **4 rounds**: Institutional, District (city), Regional, Republican.
- After each round, the system decides automatically who advances and who is eliminated.
- Students can **appeal** their score within 24 hours.
- After the republican round, places are given by percentage of points.
- Every year's results are saved, so each student has a history.

## Database
APEX stores all data in **PostgreSQL** using **SQLAlchemy**. The tables are created with **Alembic** migrations.

| Table | Relationship |
|---|---|
| schools | one school has many students |
| students | belongs to a school; has many participations |
| subjects | has many participants |
| olympiads | has many participants and appeals |
| participants | links student + subject + olympiad; has many appeals |
| appeals | belongs to a participant; `user_id` = the account that submitted it |
| users | login accounts (hashed passwords, role); optional link to a student or a school |
| assessment_attempts | finished tests of a user (score, topic results, readiness) |
| lesson_progress | learning-path lessons a user marked as done |
| conversations, messages | saved AI Tutor chats of a user |

Constraints: unique olympiad year, unique subject name, unique school per region,
grade between 5 and 11, one registration per student per subject, one appeal per round.

## How to run (Windows)
1. Install PostgreSQL and create a database called `apex`.
2. Copy `.env.example` to `.env`, set your PostgreSQL password and a random `SECRET_KEY`:

        DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/apex
        SECRET_KEY=<output of: python -c "import secrets; print(secrets.token_hex(32))">
        ACCESS_TOKEN_EXPIRE_MINUTES=60

3. Install and create the tables:

        python -m venv .venv
        .venv\Scripts\Activate.ps1
        pip install -r requirements.txt
        alembic upgrade head
        fastapi dev app/main.py

Open **http://127.0.0.1:8000/docs** (API) or **http://127.0.0.1:8000/web/** (website).

Demo data is added automatically the first time (when the database is empty):
- **2025** olympiad (id 1): completed, with results and history
- **2026** olympiad (id 2): open for registration

Data stays after restarting the server. `POST /api/demo/reset` (admin) reloads the demo data.

## Authentication and authorization (Assignment 7)

- **Users table** – unique email, full name, role (`user`, `jury`, `admin`) and a password **hash** (PBKDF2-SHA256 with a random salt, 600,000 iterations). The plain password is never stored or returned.
- **POST /auth/register** – creates a user with role `user`. Email must be valid and unique (409 if taken). Password: 8+ characters with a letter and a digit (422 otherwise).
- **POST /auth/login** – checks email and password and returns a **JWT access token** (valid 60 minutes). Wrong email or password → 401.
- **GET /auth/me** – the current user (needs a token).
- **GET /auth/users**, **PATCH /auth/users/{id}/role** – admin only.

Send the token as `Authorization: Bearer <token>`. In Swagger: run `/auth/login`, copy `access_token`, click **Authorize**, paste it.

### Demo accounts (created automatically on startup)

| Email | Password | Role |
|---|---|---|
| admin@apex.tj | Admin12345 | admin |
| jury@apex.tj | Jury12345 | jury |
| teacher@apex.tj | Teacher12345 | teacher (School 1) |
| user@apex.tj | User12345 | user (linked to student Farrukh Rahimov) |
| madina@apex.tj, behruz@apex.tj | Student12345 | user (demo students with test results) |

### Who can do what

| Action | Public | user | jury | admin |
|---|---|---|---|---|
| View schools, students, subjects, olympiads, results, statistics | ✅ | ✅ | ✅ | ✅ |
| Register a student (website form) | ✅ | ✅ | ✅ | ✅ |
| Submit an appeal (saved as the user's appeal) | – | ✅ | ✅ | ✅ |
| See own appeals (`/api/appeals/my`, `/api/appeals/{id}`) | – | owner only | owner only | all |
| Enter and view scores | – | – | ✅ | ✅ |
| Create / edit / delete data, start olympiad, publish results, close rounds, review appeals, see name↔code list | – | – | – | ✅ |

- No token or a bad/expired token → **401 Unauthorized**
- Logged in but the wrong role, or not the owner → **403 Forbidden**

## Assignment 8: full-stack application

### Website pages

| Page | File | What it shows |
|---|---|---|
| Home | `web/index.html` | hero, numbers, how it works, links to all parts, 7 subjects, FAQ |
| Olympiad | `web/olympiad.html` | rounds, rules, winners, student history, student registration |
| Learn | `web/learn.html` | adaptive / full tests, Olympiad Readiness Score, learning path, recommendations (login) |
| AI Tutor | `web/tutor.html` | chat with Gemini, saved conversations, 3 modes, 3 languages (login) |
| Profile | `web/profile.html` | account, change name and password, readiness in every subject, badges, leaderboard (login) |
| Dashboard | `web/dashboard.html` | a different panel for every role: admin, jury, teacher, student (login) |

The menu, footer and login window are shared (`web/layout.js`), so every page looks the same.

### Frontend ↔ backend
The website (`web/`) is served by FastAPI at `/web/` and calls the same REST API with `fetch`.

| File | What it does |
|---|---|
| `web/api.js` | Login / register window, keeps the JWT, sends `Authorization: Bearer <token>`, turns API errors (401, 403, 409, 422…) into readable messages, logs out when the token expires |
| `web/layout.js` | Shared menu (with a mobile ☰ menu), footer, login window |
| `web/script.js` | Public parts: statistics, subjects, results, history, student registration |
| `web/learn.js` | Learn page: tests, readiness, learning path |
| `web/tutor.js` | AI Tutor page |
| `web/profile.js` | Profile page (uses `PATCH /auth/me`, `POST /auth/me/password`, `GET /api/intelligence/overview`) |
| `web/achievements.js` | Level, streak, badges, leaderboard (Learn + Profile) |
| `web/panel.js` | Dashboard page — a different panel for every role |

| Role | Panel in the website |
|---|---|
| Student (`user`) | Submit appeals by anonymous code, follow their status |
| Jury | Enter / correct scores by anonymous code (never sees names) |
| Teacher | Class analytics for their own school |
| Admin | Olympiad control (start, publish, close round), participants, scoring, appeals review, schools & subjects, users (roles + links) |

The backend checks every permission again (401/403) — hiding a button is only for convenience.

### Deployment (Render)
`render.yaml` creates a free **PostgreSQL** database and a free **web service** (frontend + backend together).
1. render.com → **New → Blueprint** → choose this GitHub repository → **Apply**.
2. Enter `GEMINI_API_KEY` and `GEMINI_MODEL` when Render asks (they are secret and not in GitHub).
3. Render runs `pip install -r requirements.txt`, then `alembic upgrade head` and `uvicorn app.main:app --port $PORT`.
4. `DATABASE_URL` and `SECRET_KEY` are filled in automatically. `app/db.py` converts Render's `postgres://` address to `postgresql+psycopg://`.

### Debugging log (problems found and how they were fixed)
| Problem | How it was found | Fix |
|---|---|---|
| Demo reset deleted **all user accounts** | API test: login failed after `POST /api/demo/reset` | `TRUNCATE … CASCADE` also empties tables that point to students (users). Replaced with `DELETE` + sequence restart |
| Migration failed on a database with data | `alembic upgrade head` error: column `mode` is NOT NULL | Added `server_default='diagnostic'` for existing rows |
| New role `teacher` was rejected by PostgreSQL | `IntegrityError` in tests | Alembic does not detect changed CHECK constraints — wrote `drop/create_check_constraint` by hand |
| Unnamed constraints broke `alembic downgrade` | `downgrade -1` failed | Gave every constraint a name (`fk_users_student_id`, …) |
| AI tutor: 503 "not set up" | Browser Network tab + server log | The key was in `.env.example` instead of `.env`; server restarted after saving |
| AI tutor: model no longer available | Error text from Gemini | Model name moved to `GEMINI_MODEL` in `.env` (no code change) |
| AI tutor: "read operation timed out" | Error message now shows the reason | Retries (3×), longer timeout, and a list of fallback models in `GEMINI_MODEL` |
| GitHub blocked `git push` | GitHub secret scanning found the API key | Removed the key from `.env.example`, `git commit --amend` |
| Hero photo did not change | Browser cache (DevTools) | `hero.jpg?v=2` |
| Navbar cut off on laptops | Screenshots at 1140 px | Smaller gaps under 1280 px |
| Old databases had only 3 subjects | Test with a database from before | `ensure_subjects()` adds missing subjects on startup |
| "Strongest topic … (0%)" when all topics were 0% | Reading the Russian dashboard | Show it only when there is a real difference |
| Learning-path label stretched into an oval | Screenshot review | `align-items: flex-start` |

Tools used: Swagger `/docs`, browser DevTools (Console + Network), server logs, FastAPI `TestClient` test scripts, Playwright screenshots.

### Use of AI tools
An AI assistant (Claude) helped to plan features, write and review code, explain errors and write tests.
Every change was run and tested (API tests + browser), and I can explain each part of the code.
The AI Tutor inside APEX uses the Google Gemini API; its key is stored only in environment variables.

## APEX Intelligence

Open **/web/#intelligence** and log in.

- **7 subjects** – Mathematics, Physics, Informatics, Chemistry, Biology, Geography, History.
  Each has 4 topics × 3 difficulty levels = 12 hand-written, checked questions (`app/questions/`),
  in three languages. Multiple-choice answers are graded by the option number, so the language does not matter.
- **Adaptive test** – one question at a time. Start medium; 2 correct in a row → harder, 2 wrong in a row → easier and the topic is marked "needs practice". No randomness. Answers are checked on the server.
- **Full diagnostic** – all 12 questions of the subject.
- **Olympiad Readiness Score (0–100)** – accuracy 40% + hard questions 20% + consistency of last 3 tests 15% + improvement 15% + topic coverage 10%. An estimate, not an official result.
- **My Learning Path** – weakest topic first, one week per topic; lessons can be ticked as done (`lesson_progress`), progress % and the next recommended activity.
- **AI Tutor** – Google Gemini; Explain / Practice / Hint modes, answers in Tajik / Russian / English, grade from the linked student. Conversations are saved (`conversations`, `messages`); each user sees only their own.
- **Achievements** – XP (tests, lessons, tutor questions), levels, a day streak 🔥, 14 badges and a student leaderboard. Everything is calculated from real saved activity (`app/services/achievement_service.py`), nothing is stored twice. New badges pop up right after the action.
- **Teacher analytics** – class averages per topic, difficult topics, students who need support, learning-path completion; a teacher sees only their own school.

### Languages
- Website texts: `web/i18n.js` (418 keys × 3 languages). The choice is remembered in the browser.
- The browser sends the language in the `X-Lang` header (`en`, `ru`, `tg`); the backend answers with translated
  questions, topics, lessons and recommendations (`app/i18n.py`, `app/question_bank.py`). Error messages from the API stay in English.

Endpoints (login required): `GET /api/intelligence/test/{subject}`, `POST /api/intelligence/adaptive`, `POST /api/intelligence/test`,
`GET /api/intelligence/dashboard`, `POST /api/intelligence/progress`, `POST /api/intelligence/tutor`,
`GET|DELETE /api/intelligence/conversations/{id}`, `GET /api/intelligence/achievements`, `GET /api/intelligence/leaderboard`,
`GET /api/intelligence/teacher` (teacher/admin), `PATCH /auth/users/{id}/links` (admin).

## Workflows and business rules

### 1. Registration
- Grade must be between 5 and 11.
- Registration is only possible before the olympiad starts.
- A student cannot be registered twice for the same subject.
- A student can take part in at most 2 subjects.
- A school can send at most 3 students in one subject.
- Each participant automatically gets an anonymous code.

### 2. Rounds and anonymous scoring
- The jury enters scores **by code**: written work (max 60) + test (max 40) = total (max 100).
- `publish-results` announces the results; it is not possible if any score is missing.
- After publishing, scores can only change through an appeal.
- `close-round` decides who advances:
  - Rounds 1-2: students with at least **50%** (general schools) or **60%** (new-type schools) advance.
  - Round 3: in each subject, the best **4 from new-type schools** and **4 from general schools** go to the republican round.
  - Round 4: places are given (see below) and the olympiad is completed.
- A participant who breaks the rules can be **disqualified**; their points are cancelled.

### 3. Appeals
- Only after results are published, and only within **24 hours**.
- Students with **40 points or less** cannot appeal.
- Only one appeal per student per round.
- The organizer accepts (new scores are saved) or rejects the appeal.
- A round cannot be closed while appeals are pending.

### 4. Results
| Score | Place |
|---|---|
| 90-100 | 1st place - gold medal |
| 75-89 | 2nd place - silver medal |
| 50-74 (general) / 60-74 (new-type) | 3rd place - bronze medal |
| below that | Certificate of Honor |

- Final results with names are shown only after the olympiad is completed.
- Student history across all years, and statistics by region.

## Project structure
```
app/
├── main.py              # creates the app, connects routers, serves the website
├── db.py                # PostgreSQL connection (DATABASE_URL)
├── models.py            # SQLAlchemy tables
├── security.py          # password hashing + JWT
├── dependencies.py      # get_current_user, role checks
├── rules.py             # official olympiad rules (constants)
├── question_bank.py     # all subjects, study plans, translations of topics/lessons
├── questions/           # the 84 test questions (exact sciences, science, humanities) in 3 languages
├── i18n.py              # backend sentences in 3 languages + X-Lang header
├── seed.py, demo_intelligence.py   # demo data
├── schemas/             # Pydantic models (request validation)
├── services/            # business logic
└── routers/             # API endpoints
alembic/                 # database migrations
web/                     # frontend: index.html, style.css, i18n.js, api.js, script.js, intelligence.js, panel.js, img/
render.yaml              # deployment (Render Blueprint)
```

## Main endpoints
| Method | Path | What it does |
|---|---|---|
| GET/POST | `/api/schools` | list / create schools (`?region=`, `?school_type=`) |
| GET/PATCH/DELETE | `/api/schools/{id}` | one school |
| GET/POST | `/api/students` | list / create students (`?school_id=`, `?grade=`, `?search=`) |
| GET/PATCH/DELETE | `/api/students/{id}` | one student |
| GET | `/api/students/{id}/history` | student's results in all years |
| GET/POST/DELETE | `/api/subjects` | subjects |
| GET/POST | `/api/olympiads` | list / create olympiads (`?status=`) |
| GET/PATCH/DELETE | `/api/olympiads/{id}` | one olympiad |
| POST | `/api/olympiads/{id}/start` | close registration, start round 1 |
| GET/POST | `/api/olympiads/{id}/participants` | register / list participants |
| GET/DELETE | `/api/participants/{id}` | one participant / withdraw |
| POST | `/api/participants/{id}/disqualify` | disqualify a participant |
| GET/POST | `/api/olympiads/{id}/scores` | jury view / enter a score by code |
| PATCH | `/api/olympiads/{id}/scores/{code}` | correct a score |
| POST | `/api/olympiads/{id}/publish-results` | announce results, open appeals |
| POST | `/api/olympiads/{id}/close-round` | advance students to the next round |
| GET/POST | `/api/olympiads/{id}/appeals` | list / create appeals |
| PATCH | `/api/appeals/{id}` | accept or reject an appeal |
| GET | `/api/olympiads/{id}/results` | final results and places |
| GET | `/api/olympiads/{id}/statistics` | participants and places by region |

## Status codes

- 401 – not logged in or invalid token; 403 – no permission for this action

- **200** OK, **201** Created, **204** Deleted
- **400** a rule is broken (for example, a score too low to appeal)
- **404** not found
- **409** conflict (duplicate, wrong stage of the olympiad)
- **422** invalid data (Pydantic validation)
