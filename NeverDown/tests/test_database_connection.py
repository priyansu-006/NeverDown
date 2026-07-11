"""Tests for database connection helpers."""

from unittest.mock import AsyncMock

import pytest
from sqlalchemy.sql.elements import TextClause

from database.connection import check_db_connection


@pytest.mark.asyncio
async def test_check_db_connection_uses_sqlalchemy_text(monkeypatch):
    """Health checks should use an executable SQLAlchemy clause."""

    execute_mock = AsyncMock()

    class FakeConnection:
        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return None

        async def execute(self, statement):
            await execute_mock(statement)

    class FakeEngine:
        def connect(self):
            return FakeConnection()

    monkeypatch.setattr("database.connection.get_engine", lambda: FakeEngine())

    healthy = await check_db_connection()

    assert healthy is True
    statement = execute_mock.await_args.args[0]
    assert isinstance(statement, TextClause)
    assert str(statement) == "SELECT 1"
