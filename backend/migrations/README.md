# Database migrations

EduMind AI ships with Alembic configured to read `DATABASE_URL` and the SQLAlchemy
metadata from the application itself. Migrations live in `backend/migrations/versions/`.

## Development

SQLite databases are created automatically on startup for convenience. You can still
use migrations with SQLite:

```bash
cd backend
alembic upgrade head
```

## Creating a migration after a model change

```bash
cd backend
alembic revision --autogenerate -m "add attendance table"
# Review backend/migrations/versions/<revision>_*.py before committing.
alembic upgrade head
```

Autogenerate compares the live database against the models. Always review the generated
file: Alembic cannot infer data backfills, constraint names or server-side defaults.

## Production workflow

1. Set `DATABASE_URL` to PostgreSQL (`postgresql+psycopg://…`).
2. Run `alembic upgrade head` as a deploy/release step **before** starting the API.
3. Keep `backend/data/` and database credentials out of version control.

The first migration (`0001_initial_schema`) mirrors the initial model set. For a brand-new
database, `alembic upgrade head` creates every table. The API also calls
`Base.metadata.create_all()` on startup for local development; this is a no-op once the
schema exists.

## Downgrades

Each migration includes a `downgrade()` implementation. Use them carefully in production:

```bash
alembic downgrade -1
```
