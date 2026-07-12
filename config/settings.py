"""Centralized configuration using Pydantic Settings."""

from functools import lru_cache
import json
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from typing import List, Optional

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""
    
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )
    
    # Application
    APP_NAME: str = "NeverDown"
    APP_VERSION: str = "1.0.0"
    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_PUBLIC_URL: Optional[str] = None
    GITHUB_OAUTH_REDIRECT_URI: Optional[str] = None
    DEBUG: bool = False
    LOG_LEVEL: str = "INFO"
    AGENTS_HALTED: bool = False
    
    # API
    API_HOST: str = "0.0.0.0"
    API_PORT: int = 8000
    API_PREFIX: str = "/api/v1"
    API_KEY: Optional[SecretStr] = None
    
    # Database
    DATABASE_URL: str = "postgresql+asyncpg://postgres:<SUPABASE_DB_PASSWORD>@db.<SUPABASE_PROJECT_REF>.supabase.co:5432/postgres?ssl=require"
    DATABASE_POOL_SIZE: int = 5
    DATABASE_MAX_OVERFLOW: int = 10
    DATABASE_POOL_RECYCLE_SECONDS: int = 300
    
    # Redis (for task queue)
    REDIS_URL: str = "redis://localhost:6379/0"
    
    # GitHub
    GITHUB_TOKEN: Optional[SecretStr] = None
    GITHUB_APP_ID: Optional[str] = None
    GITHUB_APP_PRIVATE_KEY: Optional[SecretStr] = None
    GITHUB_WEBHOOK_SECRET: Optional[SecretStr] = None
    GITHUB_CLIENT_ID: Optional[str] = None
    GITHUB_CLIENT_SECRET: Optional[SecretStr] = None
    
    # LLM Configuration
    LLM_PROVIDER: str = "anthropic"  # or "openai"
    LLM_API_KEY: Optional[SecretStr] = None
    LLM_MODEL: str = "claude-sonnet-4-20250514"
    LLM_MAX_TOKENS: int = 4096
    LLM_TEMPERATURE: float = 0.1
    
    # Docker / Sandbox
    DOCKER_HOST: Optional[str] = None
    SANDBOX_IMAGE: str = "python:3.11-slim"
    SANDBOX_TIMEOUT: int = 300
    SANDBOX_TIMEOUT_SECONDS: int = 600
    SANDBOX_MEMORY_LIMIT: str = "512m"
    SANDBOX_CPU_LIMIT: float = 1.0
    SANDBOX_NETWORK_DISABLED: bool = True
    
    # Agent Configuration
    SANITIZER_CONFIDENCE_THRESHOLD: float = 0.9
    SANITIZER_MAX_SECRETS: int = 1000
    REASONER_CONFIDENCE_THRESHOLD: float = 0.7
    MAX_RETRIES: int = 3
    RETRY_BACKOFF_BASE: float = 2.0
    
    # Security
    ALLOWED_REPOS: List[str] = Field(default_factory=list)
    REDACTION_PATTERNS_FILE: str = "config/security_rules.yaml"
    
    # Paths
    WORKSPACE_DIR: str = "/tmp/neverdown-workspaces"
    SANITIZED_REPO_DIR: str = "/tmp/neverdown-sanitized"
    CLONE_DIR: str = "/tmp/neverdown-clones"
    CHROMA_DB_DIR: str = "/tmp/neverdown-chroma"
    EMBEDDING_PROVIDER: str = "local"
    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
    
    @field_validator("ALLOWED_REPOS", mode="before")
    @classmethod
    def parse_allowed_repos(cls, v):
        """Parse comma-separated repos list."""
        if isinstance(v, str):
            return [r.strip() for r in v.split(",") if r.strip()]
        return v or []

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, v):
        """Normalize hosted Postgres URLs to the asyncpg SQLAlchemy format."""
        if isinstance(v, str):
            value = v.strip()
            if value.startswith("postgresql+asyncpg://"):
                normalized = value
            elif value.startswith("postgresql://"):
                normalized = value.replace("postgresql://", "postgresql+asyncpg://", 1)
            elif value.startswith("postgres://"):
                normalized = value.replace("postgres://", "postgresql+asyncpg://", 1)
            else:
                return value

            parsed = urlsplit(normalized)
            if parsed.hostname and "supabase.co" in parsed.hostname:
                query = dict(parse_qsl(parsed.query, keep_blank_values=True))
                query.setdefault("ssl", "require")
                normalized = urlunsplit(
                    (parsed.scheme, parsed.netloc, parsed.path, urlencode(query), parsed.fragment)
                )
            return normalized
        return v

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug(cls, v):
        """Accept common environment-style debug values."""
        if isinstance(v, str):
            normalized = v.strip().lower()
            if normalized in {"1", "true", "yes", "on", "debug", "development", "dev"}:
                return True
            if normalized in {"0", "false", "no", "off", "release", "production", "prod"}:
                return False
        return v

    def frontend_origin(self) -> str:
        """Return the canonical frontend origin without a trailing slash."""
        return self.FRONTEND_URL.rstrip("/")

    def cors_origins(self) -> List[str]:
        """Return the explicit frontend origins allowed to use credentials."""
        return [self.frontend_origin()]

    def backend_public_origin(self) -> str:
        """Return the canonical backend origin used in public OAuth redirects."""
        if self.BACKEND_PUBLIC_URL:
            return self._normalize_backend_public_url(self.BACKEND_PUBLIC_URL)
        return f"http://localhost:{self.API_PORT}"

    def webhook_public_origin(self) -> str:
        """Return the backend origin used for public GitHub webhooks."""
        origin = self._normalize_backend_public_url(self.BACKEND_PUBLIC_URL) if self.BACKEND_PUBLIC_URL else ""
        if not origin:
            raise ValueError(
                "BACKEND_PUBLIC_URL must be configured with a public HTTPS URL before creating GitHub webhooks."
            )
        parsed = urlsplit(origin)
        host = (parsed.hostname or "").lower()
        if parsed.scheme not in {"http", "https"} or host in {"localhost", "127.0.0.1", "::1"}:
            raise ValueError(
                "BACKEND_PUBLIC_URL must point to a publicly reachable http(s) URL, not localhost."
            )

        return origin

    def github_oauth_redirect_uri(self) -> str:
        """Return the exact redirect URI that must match the GitHub OAuth app."""
        if self.GITHUB_OAUTH_REDIRECT_URI:
            return self._normalize_backend_public_url(self.GITHUB_OAUTH_REDIRECT_URI)
        return f"{self.backend_public_origin()}{self.API_PREFIX}/auth/github/callback"

    def _normalize_backend_public_url(self, url: str) -> str:
        """Normalize a backend URL to its stable base origin or base path."""
        value = url.strip().rstrip("/")
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            return value

        path = parsed.path.rstrip("/")
        api_prefix = self.API_PREFIX.rstrip("/")
        if not path or path == api_prefix:
            normalized_path = ""
        elif path.endswith(api_prefix):
            normalized_path = path[: -len(api_prefix)]
            if normalized_path == "/":
                normalized_path = ""
        else:
            normalized_path = path

        return urlunsplit((parsed.scheme, parsed.netloc, normalized_path, "", ""))


def _load_runtime_overrides() -> dict:
    import sys
    import os
    if "pytest" in sys.modules or os.environ.get("TESTING") == "true":
        state_path = Path(".runtime/frontend_state_test.json")
    else:
        state_path = Path(".runtime/frontend_state.json")
    if not state_path.exists():
        return {}

    try:
        with state_path.open("r", encoding="utf-8") as handle:
            state = json.load(handle)
    except (json.JSONDecodeError, OSError):
        return {}

    llm_settings = state.get("settings", {}).get("llm", {})
    github_settings = state.get("integrations", {}).get("github", {})
    return {
        "AGENTS_HALTED": state.get("settings", {}).get("agents_halted"),
        "BACKEND_PUBLIC_URL": state.get("settings", {}).get("backend_public_url"),
        "LLM_PROVIDER": llm_settings.get("provider"),
        "LLM_API_KEY": llm_settings.get("api_key"),
        "LLM_MODEL": llm_settings.get("model"),
        "LLM_MAX_TOKENS": llm_settings.get("max_tokens"),
        "LLM_TEMPERATURE": llm_settings.get("temperature"),
        "GITHUB_TOKEN": github_settings.get("token"),
    }


@lru_cache
def get_settings() -> Settings:
    """Get cached settings instance."""
    settings = Settings()
    overrides = {key: value for key, value in _load_runtime_overrides().items() if value is not None}
    for secret_key in ("LLM_API_KEY", "GITHUB_TOKEN"):
        if isinstance(overrides.get(secret_key), str):
            overrides[secret_key] = SecretStr(overrides[secret_key])
    return settings.model_copy(update=overrides)
