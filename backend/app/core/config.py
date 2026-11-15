# backend/app/core/config.py
"""Application configuration loaded from .env (or defaults).

Uses pydantic-settings for type-safe env handling.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    host: str = "0.0.0.0"
    port: int = 8000

    # Admin seed credentials
    admin_email: str = "admin@example.com"
    admin_password: str = "admin"

    # JWT settings
    jwt_secret_key: str = "change-me-secret-very-secure-key-1234567890"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    # Paths for embeddings & models
    embeddings_model_path: str = "./models/bge-small-en-v1.5"
    whisper_model_path: str = "./models/whisper.cpp"
    tts_model_path: str = "./models/tts.cpp"


settings = Settings()
