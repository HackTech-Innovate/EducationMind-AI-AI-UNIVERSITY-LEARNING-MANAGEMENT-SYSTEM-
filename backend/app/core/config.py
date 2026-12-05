"""Application configuration loaded from environment variables."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# edumind-ai/ (repository root)
ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = ROOT_DIR / "backend"


class Settings(BaseSettings):
    app_name: str = "EduMind AI"
    environment: str = "development"
    debug: bool = True
    api_prefix: str = "/api"

    database_url: str = f"sqlite:///{(BACKEND_DIR / 'data' / 'edumind.db').as_posix()}"

    jwt_secret_key: str = "dev-insecure-secret-change-me-use-at-least-32-bytes"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 14

    storage_path: str = str(ROOT_DIR / "storage")
    max_upload_mb: int = 25

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_embedding_model: str = "gemini-embedding-001"
    gemini_api_base_url: str = ""
    gemini_timeout_seconds: float = 90.0

    frontend_url: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    seed_demo_password: str = "Demo@12345"
    rate_limit_per_minute: int = 120
    ai_rate_limit_per_minute: int = 20

    model_config = SettingsConfigDict(
        env_file=(ROOT_DIR / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @field_validator("database_url", mode="before")
    @classmethod
    def _default_db(cls, value: object) -> object:
        # An empty DATABASE_URL in .env should fall back to the local SQLite file.
        if value in (None, "", "sqlite://"):
            return f"sqlite:///{(BACKEND_DIR / 'data' / 'edumind.db').as_posix()}"
        if isinstance(value, str) and value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+psycopg://", 1)
        if isinstance(value, str) and value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def ai_configured(self) -> bool:
        return bool(self.gemini_api_key.strip())

    @property
    def storage_dir(self) -> Path:
        path = Path(self.storage_path)
        if not path.is_absolute():
            path = ROOT_DIR / path
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
