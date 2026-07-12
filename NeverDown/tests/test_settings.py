"""Tests for settings normalization helpers."""

from config.settings import Settings


def test_database_url_is_normalized_to_asyncpg():
    settings = Settings(
        DATABASE_URL="postgresql://postgres:secret@db.example.supabase.co:5432/postgres?ssl=require"
    )

    assert settings.DATABASE_URL == "postgresql+asyncpg://postgres:secret@db.example.supabase.co:5432/postgres?ssl=require"


def test_supabase_database_url_gets_ssl_require_when_missing():
    settings = Settings(
        DATABASE_URL="postgresql://postgres:secret@db.example.supabase.co:5432/postgres"
    )

    assert settings.DATABASE_URL == "postgresql+asyncpg://postgres:secret@db.example.supabase.co:5432/postgres?ssl=require"


def test_backend_public_url_normalization_strips_api_prefix():
    settings = Settings(BACKEND_PUBLIC_URL="https://api.example.com/api/v1")

    assert settings.backend_public_origin() == "https://api.example.com"
    assert settings.github_oauth_redirect_uri() == "https://api.example.com/api/v1/auth/github/callback"


def test_webhook_public_origin_rejects_localhost():
    settings = Settings(BACKEND_PUBLIC_URL="http://localhost:8000")

    try:
        settings.webhook_public_origin()
        raised = False
    except ValueError as exc:
        raised = True
        assert "publicly reachable" in str(exc)

    assert raised
