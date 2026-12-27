import os
import secrets
from typing import List, Literal, Union
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

    # Application
    APP_NAME: str = "AI Startup Co-Founder Team"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: str = "production"
    DEBUG: bool = False

    # LLM Settings
    LLM_PROVIDER: Literal["openrouter", "openai", "gemini", "anthropic", "ollama"] = "openrouter"
    OPENROUTER_API_KEY: str = ""
    LLM_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    LOCAL_ONLY: bool = False
    OLLAMA_BASE_URL: str = "http://localhost:11434"

    @field_validator("OLLAMA_BASE_URL")
    @classmethod
    def validate_ollama_address(cls, value, info):
        if info.data.get("LOCAL_ONLY"):
            import httpx
            endpoint = httpx.URL(value)
            if endpoint.scheme not in ("http", "https") or endpoint.host not in ("127.0.0.1", "localhost", "::1"):
                raise ValueError("Local-only mode requires loopback Ollama")
        return value

    # Default model identifiers
    MODEL_DEFAULT: str = "openai/gpt-4o"
    MODEL_CRITIC: str = "google/gemini-2.0-flash"

    # Search Configuration
    SEARCH_PROVIDER: Literal["duckduckgo", "tavily", "serpapi"] = "duckduckgo"
    SEARCH_API_KEY: str = ""

    # Database & Redis
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/cofounder"
    DATABASE_SYNC_URL: str = "postgresql+psycopg2://postgres:postgres@localhost:5432/cofounder"
    REDIS_URL: str = "redis://localhost:6379/0"

    # Security & Auth
    JWT_SECRET: str = Field(default_factory=lambda: os.getenv("JWT_SECRET") or secrets.token_urlsafe(32))
    API_KEY: str = ""

    @classmethod
    def validate_non_empty_jwt_secret(cls, v: str, environment: str) -> str:
        """Ensure JWT_SECRET is never empty, rejecting blank secrets in production."""
        cleaned = (v or "").strip()
        if not cleaned:
            if (environment or "").lower() == "production":
                raise ValueError("JWT_SECRET must be non-empty in production.")
            return secrets.token_urlsafe(32)
        return cleaned
    CORS_ORIGINS: Union[List[str], str] = Field(default_factory=lambda: [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ])

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v

    # Pipeline Thresholds & Constraints
    MODE: Literal["single_agent", "multi_no_debate", "multi_debate"] = "multi_debate"
    SCORE_THRESHOLD: float = 7.0
    DEBATE_MAX_ROUNDS: int = 2
    MAX_RETRIES_PER_AGENT: int = 2
    MAX_TOKENS_PER_RUN: int = 80000
    MAX_BUDGET_USD_PER_RUN: float = 2.0
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_RUNS_PER_HOUR: int = 10

    # Exports & Storage
    EXPORTS_DIR: str = "./exports_storage"


settings = Settings()
