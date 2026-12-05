#!/bin/sh
set -e

# Optional demo data. Safe to run repeatedly: the seed script is idempotent.
# Set SEED_DEMO_DATA=false for a clean production database.
if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  echo "Seeding demo data (SEED_DEMO_DATA=true)…"
  python scripts/seed.py
fi

exec uvicorn app.main:app --host 0.0.0.0 --port 8000
