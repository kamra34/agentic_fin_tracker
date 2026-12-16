from pydantic_settings import BaseSettings
from typing import List
import os
from pathlib import Path
from pydantic import field_validator


class Settings(BaseSettings):
    PROJECT_NAME: str = "Financial Tracker API"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"

    # Database
    DATABASE_URL: str
    OLD_DATABASE_URL: str = ""  # Optional: for reference only

    # CORS - accepts comma-separated string from .env
    ALLOWED_ORIGINS: str = "https://agentic-fin-tracker.vercel.app,http://localhost:5174,http://localhost:3000"

    # Security
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    # Refresh tokens keep a browser / phone signed in without re-entering the password.
    REFRESH_TOKEN_EXPIRE_DAYS: int = 60

    # OpenAI Configuration
    OPENAI_API_KEY: str
    MODEL_ID: str = "gpt-4o"

    class Config:
        env_file = str(Path(__file__).parent.parent.parent / ".env")
        case_sensitive = True
        extra = "ignore"  # Ignore extra fields from .env

    @property
    def cors_origins(self) -> List[str]:
        """Parse ALLOWED_ORIGINS string into list"""
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",")]


settings = Settings()
