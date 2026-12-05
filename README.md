# EduMind AI

An AI-powered university learning management system: a role-aware LMS with document-grounded
study tools, AI notes and tutoring, assessments, viva practice, analytics and institution
administration — built as a real full-stack application with persistent data, authentication
and server-side AI calls.

<p align="center">
  <strong>React 18 · TypeScript · Vite · Tailwind CSS · Recharts</strong><br />
  <strong>FastAPI · SQLAlchemy 2 · SQLite / PostgreSQL · Google Gemini</strong>
</p>

---

## What is included

### Student workspace
- Personal dashboard with real study minutes, streak, assessment performance, subject mastery,
  weekly activity and recommendations computed from stored data.
- Subjects, syllabus units, enrollment and per-subject progress.
- Secure document library with uploads (PDF, DOCX, PPTX, XLSX, TXT, CSV, Markdown, images),
  text extraction, chunking, processing status and retry.
- AI notes in 10 formats (detailed, revision, exam-oriented, formula sheet, Q&A and more),
  with citations, section regeneration, editing and PDF/DOCX export.
- RAG tutor with cited answers, subject filters, strict “answer only from my materials” mode,
  conversation history and source snippets.
- Question-paper practice, auto-graded quizzes with explanations, mastery tracking and
  weak-topic detection.
- AI viva (oral exam) with a structured question flow, per-answer evaluation and a final report.
- Descriptive-answer evaluation with rubrics, AI advisory marks and teacher review.
- Assignments with submission, grading feedback and due-date awareness.
- Analytics, weak-topic insights and recommendations grounded in performance data.
- AI study planner with daily tasks, rescheduling and completion tracking.

### Teacher workspace
- Class dashboard: students, subjects, average performance, assignment completion and
  pending reviews.
- Student directory with subject context.
- Assignment creation, submission review and grading.
- AI evaluation review queue: approve, adjust or publish marks with feedback.
- Announcements to a subject cohort.
- Class analytics and support-student detection.

### Administrator workspace
- Platform overview: people, subjects, documents, storage, AI calls/tokens and active users.
- User provisioning, role assignment, suspension and restoration.
- Academic setup: departments, courses, academic sessions and semesters.
- AI usage history (model, tokens, latency, status) and audit trail with context details.
- Runtime configuration and storage breakdown.

### Platform
- JWT access/refresh authentication, PBKDF2-SHA256 password hashing, role-based access control
  and per-resource ownership checks.
- Secure uploads with extension/MIME/size validation, hashed filenames and per-user document
  isolation.
- Gemini integration confined to the backend, with structured JSON output, retries, timeouts,
  token/latency logging and graceful degradation.
- In-app notifications, audit logs, AI usage logs, rate limiting and security headers.
- Light/dark theme, responsive sidebar, accessible dialogs and Recharts visualisations.

---

## Architecture

```text
edumind-ai/
├── backend/
│   ├── app/
│   │   ├── api/routers/     # auth, subjects, documents, ai_*, teacher, admin, analytics…
│   │   ├── core/            # config, database, security, dependencies
│   │   ├── models/          # SQLAlchemy models
│   │   ├── schemas/         # Pydantic request/response models
│   │   └── services/        # Gemini, RAG, extraction, analytics, planning, evaluation
│   ├── migrations/          # Alembic environment + initial migration
│   ├── scripts/             # seed.py, smoke.py
│   └── tests/               # pytest suite
├── frontend/
│   └── src/
│       ├── components/      # design system, charts, markdown, documents
│       ├── contexts/        # auth, theme, toast
│       ├── layout/          # responsive dashboard shell
│       ├── pages/           # landing, auth, student, teacher, admin
│       └── lib/             # API client, utilities, types
├── storage/                 # uploaded documents and avatars (runtime)
├── docker-compose.yml
└── .env.example
```

The API is served under `/api`; interactive documentation is available at `/api/docs`.
The frontend dev server proxies `/api` to the backend, and the production Nginx image
proxies the same path to the backend service.

---

## Quick start (local development)

### Prerequisites
- Python **3.11+** (3.12 recommended)
- Node.js **20+**
- A Gemini API key is optional. Everything except AI generation still works without it.

### 1. Backend

```bash
cd edumind-ai
python -m venv backend/.venv

# Windows
backend\.venv\Scripts\activate
# macOS / Linux
source backend/.venv/bin/activate

pip install -r backend/requirements.txt
```

Create the environment file and optionally add your Gemini key:

```bash
cp .env.example .env          # Windows: copy .env.example .env
```

```dotenv
GEMINI_API_KEY=your-key-here
GEMINI_MODEL=gemini-2.5-flash
JWT_SECRET_KEY=replace-with-a-long-random-secret
```

Seed the demo university and start the API:

```bash
cd backend
python scripts/seed.py
python -m uvicorn app.main:app --reload --port 8000
```

- API: <http://127.0.0.1:8000/api>
- Swagger UI: <http://127.0.0.1:8000/api/docs>
- Health: <http://127.0.0.1:8000/api/health>

The default local database is SQLite at `backend/data/edumind.db`. Uploads are stored in
`storage/` and created automatically on first start.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The Vite proxy forwards `/api` to `http://127.0.0.1:8000`
(override with `VITE_API_PROXY`).

For the fastest local experience, run the production build with the same API proxy:

```bash
npm run build
npm run preview        # http://127.0.0.1:4173
```

Routes are code-split and the Vite cache is kept in the OS temp directory (not OneDrive) to
avoid file-sync stalls. Override the cache location with `VITE_CACHE_DIR` and the bind address
with `VITE_HOST` if needed.

### Demo accounts

Seed data is idempotent; run `python scripts/seed.py --reset` to rebuild it (development only).

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@edumind.ai` | `Demo@12345` |
| Teacher | `priya@edumind.ai` | `Demo@12345` |
| Student | `aarav@student.edumind.ai` | `Demo@12345` |
| Student | `sara@student.edumind.ai` | `Demo@12345` |

The seed includes departments, courses, subjects and units, a processed DSA study document,
an assignment, quiz history and a starter study plan.

> Change the demo password with `SEED_DEMO_PASSWORD` before seeding anything that is not a
> disposable demo environment. Never use the demo accounts or default JWT secret in production.

---

## Docker

The Compose stack runs PostgreSQL 16 (pgvector image), the FastAPI backend and an Nginx-served
production frontend.

```bash
cd edumind-ai
copy .env.example .env      # set JWT_SECRET_KEY, POSTGRES_PASSWORD, optionally GEMINI_API_KEY
docker compose up --build
```

| Service | URL |
| --- | --- |
| App | <http://localhost:8080> |
| API | <http://localhost:8000/api> |
| API docs | <http://localhost:8000/api/docs> |

Compose seeds demo data on first boot (`SEED_DEMO_DATA=true`). Set it to `false` for a clean
installation. Database and uploaded files persist in the `db_data` and `storage_data` volumes.

Useful commands:

```bash
docker compose logs -f backend
docker compose exec backend python scripts/seed.py
docker compose down            # keep data
docker compose down -v         # delete database and uploads
```

### Database migrations with Docker

```bash
docker compose exec backend alembic upgrade head
docker compose exec backend alembic revision --autogenerate -m "describe change"
```

---

## Configuration

All settings are read from environment variables or `.env` (repository root or `backend/.env`).
Start from `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | empty | Enables all AI generation. Server-side only. |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Text model for notes, tutoring, exams, evaluation. |
| `GEMINI_EMBEDDING_MODEL` | `text-embedding-004` | Embedding model for RAG. |
| `GEMINI_TIMEOUT_SECONDS` | `90` | Per-request Gemini timeout. |
| `DATABASE_URL` | local SQLite | `postgresql+psycopg://user:pass@host:5432/edumind` for PostgreSQL. |
| `JWT_SECRET_KEY` | insecure dev value | Signing key; use 32+ random bytes in production. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access-token lifetime. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `14` | Refresh-token lifetime. |
| `STORAGE_PATH` | `./storage` | Upload directory (relative paths resolve from repo root). |
| `MAX_UPLOAD_MB` | `25` | Per-file upload limit. |
| `ENVIRONMENT` / `DEBUG` | `development` / `true` | Enable debug-only reset-token responses. |
| `FRONTEND_URL` | `http://localhost:5173` | Used in password-reset links. |
| `CORS_ORIGINS` | localhost dev origins | Comma-separated allowed origins. |
| `RATE_LIMIT_PER_MINUTE` | `120` | General API requests per client per minute. |
| `AI_RATE_LIMIT_PER_MINUTE` | `20` | AI requests per client per minute. |
| `SEED_DEMO_PASSWORD` | `Demo@12345` | Password used by the seed script. |

### About AI configuration
- AI features return a clear **503** with a `GEMINI_API_KEY` message when no key is configured.
  The app never fabricates AI output.
- Without a key, document extraction, chunking and local hashed embeddings still work, so
  uploads, search and the rest of the LMS remain usable.
- With a key, Gemini embeddings are used for retrieval and AI usage is recorded in
  `ai_usage_logs` (model, prompt/output tokens, latency, status).
- Change the model with `GEMINI_MODEL` — no code change required.

### Optional OCR
Scanned PDFs and images can be OCR’d when these are installed in the backend environment:

```bash
pip install pytesseract pillow
# plus the Tesseract OCR binary for your operating system
```

Without OCR, extraction reports a clear error for unreadable scans; normal text documents
are unaffected.

---

## Testing

Backend:

```bash
cd backend
python -m pytest
```

The suite covers authentication/RBAC, subject/enrollment flows, upload validation and document
isolation, mocked Gemini interactions for notes/chat/papers/quizzes/viva/evaluation/planner,
and error handling when AI is unconfigured or upstream fails.

End-to-end smoke checks against the seeded database:

```bash
cd backend
python scripts/smoke.py
```

Frontend type-check and production build:

```bash
cd frontend
npm run typecheck
npm run build
```

---

## API overview

| Area | Base path | Highlights |
| --- | --- | --- |
| Auth | `/api/auth` | register, login, refresh, logout, profile, avatar, password reset |
| Subjects | `/api/subjects` | catalog, units, enroll/drop, teacher directory, students |
| Documents | `/api/documents` | upload, list, text, download, reprocess, delete |
| AI notes | `/api/ai` | generate, list, regenerate section, edit, export PDF/DOCX |
| AI tutor | `/api/ai` | chat, conversations, history, strict mode |
| Exams | `/api/ai` | papers, quizzes, attempts, answer evaluation, teacher review |
| Viva | `/api/ai/viva` | start, answer, finish, reports |
| Study plans | `/api` | generate plan, list, reschedule, toggle tasks |
| Analytics | `/api/analytics` | dashboard, performance, weak topics, AI advice |
| Assignments | `/api/assignments` | list, submit |
| Teacher | `/api/teacher` | courses, students, assignments, grading, reviews, analytics |
| Admin | `/api/admin` | users, academics, analytics, AI usage, audit, storage, config |
| Notifications | `/api/notifications` | list, unread count, mark read |

Full request/response schemas are available in Swagger at `/api/docs`.

---

## Database and migrations

Development uses SQLite and creates tables automatically on startup. A production-ready
Alembic setup ships with the project, including an initial schema migration:

```bash
cd backend
alembic upgrade head
alembic current
alembic revision --autogenerate -m "describe change"
```

See [`backend/migrations/README.md`](backend/migrations/README.md) for the production workflow.
For PostgreSQL, set `DATABASE_URL` and run migrations before starting the API. Embeddings are
stored as JSON vectors and cosine-ranked in Python, so `pgvector` is optional.

---

## Security notes

- Gemini credentials stay on the server; the frontend never receives the API key.
- Passwords are hashed with PBKDF2-SHA256; JWTs use configurable expiry and refresh rotation.
- Role checks are enforced server-side on every admin, teacher and student-scoped route.
  Document queries are scoped to the owner, and teachers/admins only access permitted records.
- Uploads are validated by extension, MIME type and size, stored under hashed names, and
  downloads require authentication.
- Audit logs record security-relevant actions; AI logs record model, tokens and latency.
- Rate limiting and security headers are applied by middleware.
- For production: set a strong `JWT_SECRET_KEY`, disable `DEBUG`, configure TLS at the edge,
  move uploads to durable object storage if needed, and back up PostgreSQL.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| AI features return 503 | Set `GEMINI_API_KEY` in `.env`, restart the backend, check `/api/health`. |
| `Cannot reach the server` | Start the backend on port 8000; confirm the Vite proxy target. |
| Password reset gives no link | Reset URLs are returned only in development/debug; configure email delivery for production. |
| OCR returns no text | Install `pytesseract`, `pillow` and the Tesseract binary. |
| Port already in use | Set `BACKEND_PORT` / `FRONTEND_PORT` for Compose, or run Vite on another port. |
| Postgres connection refused in Docker | Wait for the `db` health check; inspect `docker compose logs db`. |

---

## License

Released for educational and demonstration use. Review third-party dependency licenses before
commercial redistribution.
