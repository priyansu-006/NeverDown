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
