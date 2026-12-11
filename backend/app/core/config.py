"""Settings, read from the environment and backend/.env."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    APP_ENV: str = "dev"  # dev | test | prod
    DATABASE_URL: str
    TEST_DATABASE_URL: str | None = None

    JWT_SECRET: str
    ACCESS_TOKEN_MINUTES: int = 15
    REFRESH_TOKEN_DAYS: int = 30

    # comma separated; read through `allowed_origins`
    ALLOWED_ORIGINS: str = "http://localhost:3000"
    COOKIE_SECURE: bool = False

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "AI Academy <no-reply@example.com>"

    GOOGLE_CLIENT_ID: str = ""
    APPLE_CLIENT_ID: str = ""  # the Services ID
    APPLE_REDIRECT_URI: str = ""  # registered with Apple; the popup flow still needs it

    SEED_DEMO_PASSWORD: str = ""

    # Google Gemini, used to write whole draft courses (app/services/course_ai.py).
    # Without a key the "Generate with AI" endpoint answers 503 ai_unavailable.
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_TIMEOUT_SECONDS: int = 180

    # Uploaded lesson videos are stored here (relative paths are under backend/)
    MEDIA_DIR: str = "media"
    MAX_VIDEO_MB: int = 2048
    MAX_FILE_MB: int = 50
    DRIVE_QUOTA_GB: int = 50  # the whole Drive, the trash included

    # Initial accounts, created when the API starts if they don't exist yet
    # (app/services/bootstrap.py). Leave an email empty to skip that account.
    # Later changes here don't touch an existing account's password.
    INIT_ADMIN_EMAIL: str = ""
    INIT_ADMIN_NAME: str = "Academy Admin"
    INIT_ADMIN_PASSWORD: str = ""
    INIT_MENTOR_EMAIL: str = ""
    INIT_MENTOR_NAME: str = "Academy Mentor"
    INIT_MENTOR_PASSWORD: str = ""
    INIT_STUDENT_EMAIL: str = ""
    INIT_STUDENT_NAME: str = "Academy Student"
    INIT_STUDENT_PASSWORD: str = ""
    INIT_STUDENT_PLAN: str = "professional"  # none | monthly | professional | firm

    # account protection
    MAX_FAILED_LOGINS: int = 5
    LOCKOUT_MINUTES: int = 15
    OTP_MINUTES: int = 10
    OTP_MAX_ATTEMPTS: int = 5
    OTP_RESEND_SECONDS: int = 60

    @field_validator("JWT_SECRET")
    @classmethod
    def strong_secret(cls, v: str) -> str:
        if len(v) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters")
        return v

    @property
    def allowed_origins(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    @property
    def is_dev(self) -> bool:
        return self.APP_ENV in ("dev", "test")

    @property
    def database_url(self) -> str:
        if self.APP_ENV == "test" and self.TEST_DATABASE_URL:
            return self.TEST_DATABASE_URL
        return self.DATABASE_URL


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]


settings = get_settings()
