"""Tests for the API endpoints."""

from datetime import datetime
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from unittest.mock import AsyncMock, patch

from api.main import app
from api.routes.auth import GITHUB_NEXT_COOKIE, GITHUB_STATE_COOKIE
from config.settings import get_settings
from database.connection import get_db_session
from models.incident import (
    Incident,
    IncidentMetadata,
    IncidentSeverity,
    IncidentSource,
    IncidentStatus,
    RepositoryInfo,
)


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    """Reset dependency overrides between tests."""
    app.dependency_overrides.clear()
    get_settings.cache_clear()
    yield
    app.dependency_overrides.clear()
    get_settings.cache_clear()


@pytest.fixture
async def client():
    """Create async test client without Starlette TestClient warnings."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as test_client:
        yield test_client


@pytest.fixture
def auth_headers():
    """Headers with valid API key."""
    return {"X-API-Key": "test-api-key"}


@pytest.fixture
def incident_payload():
    """Valid request payload for creating incidents."""
    return {
        "title": "Test incident",
        "source": "manual",
        "metadata": {
            "repository": {
                "url": "https://github.com/test/repo",
                "branch": "main",
            }
        },
    }


def make_incident(status: IncidentStatus = IncidentStatus.MONITORING) -> Incident:
    """Build an incident model for API test responses."""
    now = datetime.utcnow()
    return Incident(
        id=uuid4(),
        title="Test incident",
        severity=IncidentSeverity.MEDIUM,
        source=IncidentSource.MANUAL,
        status=status,
        current_state="MONITORING_STARTED" if status == IncidentStatus.MONITORING else None,
        metadata=IncidentMetadata(
            repository=RepositoryInfo(
                url="https://github.com/test/repo",
                branch="main",
            )
        ),
        timeline=[],
        created_at=now,
        updated_at=now,
    )


class TestHealthEndpoints:
    """Tests for health check endpoints."""
    
    @pytest.mark.asyncio
    async def test_health_check(self, client):
        """Should return health status."""
        response = await client.get("/health")
        
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert "timestamp" in data
    
    @pytest.mark.asyncio
    async def test_liveness(self, client):
        """Should return liveness status."""
        response = await client.get("/health/live")
        
        assert response.status_code == 200
        assert response.json()["status"] == "alive"
    
    @pytest.mark.asyncio
    async def test_readiness(self, client):
        """Should return readiness status."""
        response = await client.get("/health/ready")
        
        # Might fail if no DB, but should return valid response
        assert response.status_code in (200, 503)


class TestIncidentEndpoints:
    """Tests for incident management endpoints."""
    
    @pytest.mark.asyncio
    async def test_create_incident_requires_auth(self, client, incident_payload):
        """Should require API key for incident creation."""
        settings = get_settings()
        app.dependency_overrides[get_db_session] = AsyncMock()

        with patch.object(settings, "API_KEY", create=True) as mocked_api_key:
            mocked_api_key.get_secret_value.return_value = "test-api-key"
            response = await client.post(
                "/api/v1/incidents",
                json=incident_payload,
            )
        
        assert response.status_code == 401
    
    @pytest.mark.asyncio
    async def test_create_incident_with_auth(self, client, auth_headers, incident_payload):
        """Should create incident with valid auth."""
        settings = get_settings()
        mock_session = AsyncMock()

        async def override_db():
            yield mock_session

        app.dependency_overrides[get_db_session] = override_db

        created_incident = make_incident()
        updated_incident = make_incident()
        updated_incident.id = created_incident.id
        updated_incident.timeline = created_incident.timeline

        mock_repo = AsyncMock()
        mock_repo.create.return_value = created_incident
        mock_repo.add_timeline_event.return_value = updated_incident
        mock_repo.update_status.return_value = updated_incident
        mock_repo.get_by_id.return_value = updated_incident

        with patch.object(settings, "API_KEY", create=True) as mocked_api_key:
            mocked_api_key.get_secret_value.return_value = "test-api-key"
            with patch("api.routes.incidents.check_sha_deduplication", new=AsyncMock(return_value=None)):
                with patch("api.routes.incidents.IncidentRepository", return_value=mock_repo):
                    response = await client.post(
                        "/api/v1/incidents",
                        headers=auth_headers,
                        json=incident_payload,
                    )
        
        assert response.status_code == 201
        body = response.json()
        assert body["title"] == "Test incident"
        assert body["status"] == "monitoring"
        mock_repo.create.assert_awaited_once()
        mock_repo.add_timeline_event.assert_awaited()
        mock_repo.update_status.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_create_incident_allows_dashboard_session_cookie(self, client, incident_payload, monkeypatch):
        """Dashboard-origin requests should work with the lightweight app session cookie."""
        monkeypatch.setenv("API_KEY", "server-side-key")
        get_settings.cache_clear()

        mock_session = AsyncMock()

        async def override_db():
            yield mock_session

        app.dependency_overrides[get_db_session] = override_db

        created_incident = make_incident()
        updated_incident = make_incident()
        updated_incident.id = created_incident.id
        updated_incident.timeline = created_incident.timeline

        mock_repo = AsyncMock()
        mock_repo.create.return_value = created_incident
        mock_repo.add_timeline_event.return_value = updated_incident
        mock_repo.update_status.return_value = updated_incident
        mock_repo.get_by_id.return_value = updated_incident

        client.cookies.set("neverdown_app_session", "active")

        with patch("api.routes.incidents.IncidentRepository", return_value=mock_repo):
            response = await client.post(
                "/api/v1/incidents",
                json=incident_payload,
            )

        assert response.status_code == 201

    @pytest.mark.asyncio
    async def test_retry_monitoring_incident_without_real_logs_is_rejected(self, client):
        """Monitoring-only incidents should not be forced through a fake retry pipeline."""

        monitoring_incident = make_incident(status=IncidentStatus.MONITORING)
        monitoring_incident.logs = None

        mock_session = AsyncMock()

        async def override_db():
            yield mock_session

        app.dependency_overrides[get_db_session] = override_db

        mock_repo = AsyncMock()
        mock_repo.get_by_id.return_value = monitoring_incident

        with patch("api.routes.incidents.IncidentRepository", return_value=mock_repo):
            response = await client.post(f"/api/v1/incidents/{monitoring_incident.id}/retry")

        assert response.status_code == 400
        assert "monitoring mode" in response.json()["detail"]


class TestWebhookEndpoints:
    """Tests for webhook handling."""
    
    @pytest.mark.asyncio
    async def test_github_webhook_requires_signature(self, client):
        """GitHub webhook should require valid signature."""
        response = await client.post(
            "/api/v1/webhooks/github",
            json={"action": "completed"},
        )
        
        # Should fail without signature
        assert response.status_code in (400, 401, 403)
    
    @pytest.mark.asyncio
    async def test_datadog_webhook_format(self, client):
        """Datadog webhook should accept monitor alerts."""
        # This is a simplified test - real webhook would need auth
        response = await client.post(
            "/api/v1/webhooks/datadog",
            json={
                "event_type": "test",
                "alert_type": "info",
            },
        )
        
        # Should at least parse the request
        assert response.status_code != 500


class TestGitHubWebhookIntegration:
    """Tests for GitHub repository webhook setup."""

    @pytest.mark.asyncio
    async def test_github_webhook_rejects_localhost_callback(self, client, monkeypatch):
        """Webhook creation should fail fast when the backend URL is not public."""
        monkeypatch.setenv("GITHUB_TOKEN", "ghp_test_token")
        monkeypatch.setenv("GITHUB_WEBHOOK_SECRET", "secret")
        monkeypatch.setenv("BACKEND_PUBLIC_URL", "http://localhost:8000")
        get_settings.cache_clear()

        response = await client.post(
            "/api/v1/integrations/github/webhook",
            json={"repo_url": "https://github.com/acme/my.repo"},
        )

        assert response.status_code == 400
        assert "publicly reachable" in response.json()["detail"]

    @pytest.mark.asyncio
    async def test_github_webhook_uses_public_backend_url(self, client, monkeypatch):
        """Webhook creation should use the configured public backend origin."""
        monkeypatch.setenv("GITHUB_TOKEN", "ghp_test_token")
        monkeypatch.setenv("GITHUB_WEBHOOK_SECRET", "secret")
        monkeypatch.setenv("BACKEND_PUBLIC_URL", "https://api.neverdown.dev")
        get_settings.cache_clear()

        captured = {}

        async def fake_create_webhook(self, owner, repo, webhook_url, secret):
            captured["owner"] = owner
            captured["repo"] = repo
            captured["webhook_url"] = webhook_url
            captured["secret"] = secret
            return {"id": 123, "url": webhook_url}

        with patch("api.routes.integrations.GitHubClient.create_webhook", new=fake_create_webhook), patch(
            "api.routes.integrations.store.add_monitored_repository",
            return_value={},
        ):
            response = await client.post(
                "/api/v1/integrations/github/webhook",
                json={"repo_url": "https://github.com/acme/my.repo"},
            )

        assert response.status_code == 200
        assert captured["webhook_url"] == "https://api.neverdown.dev/api/v1/webhooks/github"
        assert captured["owner"] == "acme"
        assert captured["repo"] == "my.repo"


class TestGitHubOAuthEndpoints:
    """Tests for GitHub OAuth configuration and callback handling."""

    @pytest.mark.asyncio
    async def test_github_login_uses_configured_redirect_uri(self, client, monkeypatch):
        """Login should use the canonical configured callback URL."""
        monkeypatch.setenv("GITHUB_CLIENT_ID", "client-123")
        monkeypatch.setenv("BACKEND_PUBLIC_URL", "https://api.neverdown.dev")
        monkeypatch.setenv("FRONTEND_URL", "https://app.neverdown.dev")
        monkeypatch.delenv("GITHUB_OAUTH_REDIRECT_URI", raising=False)
        get_settings.cache_clear()

        response = await client.get("/api/v1/auth/github/login?next=/settings", follow_redirects=False)

        assert response.status_code == 307
        location = response.headers["location"]
        assert "client_id=client-123" in location
        assert "redirect_uri=https://api.neverdown.dev/api/v1/auth/github/callback" in location
        assert "scope=repo,user" in location
        assert GITHUB_STATE_COOKIE in response.cookies
        assert response.cookies[GITHUB_NEXT_COOKIE].strip('"') == "/settings"

    @pytest.mark.asyncio
    async def test_github_callback_uses_stable_redirect_uri_and_hides_token(self, client, monkeypatch):
        """Callback should exchange with the canonical URI and return without exposing the token."""
        monkeypatch.setenv("GITHUB_CLIENT_ID", "client-123")
        monkeypatch.setenv("GITHUB_CLIENT_SECRET", "secret-xyz")
        monkeypatch.setenv("GITHUB_OAUTH_REDIRECT_URI", "https://api.neverdown.dev/api/v1/auth/github/callback")
        monkeypatch.setenv("FRONTEND_URL", "https://app.neverdown.dev")
        get_settings.cache_clear()

        token_response = SimpleNamespace(
            status_code=200,
            json=lambda: {"access_token": "gho_secret_token"},
            text='{"access_token":"gho_secret_token"}',
        )
        user_response = SimpleNamespace(
            status_code=200,
            json=lambda: {"login": "octocat"},
        )
        mock_client = AsyncMock()
        mock_client.post.return_value = token_response
        mock_client.get.return_value = user_response
        mock_async_client = AsyncMock()
        mock_async_client.__aenter__.return_value = mock_client
        mock_async_client.__aexit__.return_value = None

        with patch("api.routes.auth.httpx.AsyncClient", return_value=mock_async_client):
            client.cookies.set(GITHUB_STATE_COOKIE, "expected-state")
            client.cookies.set(GITHUB_NEXT_COOKIE, "/dashboard")
            response = await client.get(
                "/api/v1/auth/github/callback?code=oauth-code&state=expected-state",
                follow_redirects=False,
            )

        assert response.status_code == 303
        location = response.headers["location"]
        assert location == "https://app.neverdown.dev/dashboard?github=connected&github_user=octocat"
        assert "gho_secret_token" not in location
        mock_client.post.assert_awaited_once()
        assert mock_client.post.await_args.kwargs["data"]["redirect_uri"] == "https://api.neverdown.dev/api/v1/auth/github/callback"

    @pytest.mark.asyncio
    async def test_github_callback_state_mismatch_redirects_with_error(self, client, monkeypatch):
        """State mismatches should fail safely and redirect with an explicit error."""
        monkeypatch.setenv("GITHUB_CLIENT_ID", "client-123")
        monkeypatch.setenv("GITHUB_CLIENT_SECRET", "secret-xyz")
        monkeypatch.setenv("FRONTEND_URL", "https://app.neverdown.dev")
        get_settings.cache_clear()

        client.cookies.set(GITHUB_STATE_COOKIE, "expected-state")
        client.cookies.set(GITHUB_NEXT_COOKIE, "/dashboard")
        response = await client.get(
            "/api/v1/auth/github/callback?code=oauth-code&state=wrong-state",
            follow_redirects=False,
        )

        assert response.status_code == 303
        assert response.headers["location"].startswith("https://app.neverdown.dev/dashboard?github=error")


class TestAPIDocumentation:
    """Tests for API documentation."""
    
    @pytest.mark.asyncio
    async def test_openapi_schema(self, client):
        """Should expose OpenAPI schema."""
        response = await client.get("/openapi.json")
        
        assert response.status_code == 200
        schema = response.json()
        assert "openapi" in schema
        assert "paths" in schema
    
    @pytest.mark.asyncio
    async def test_docs_endpoint(self, client):
        """Should serve API documentation."""
        response = await client.get("/docs")
        
        assert response.status_code == 200
        assert "text/html" in response.headers["content-type"]


class TestDashboardEndpoints:
    """Tests for dashboard summary resilience."""

    @pytest.mark.asyncio
    async def test_dashboard_summary_falls_back_when_database_query_fails(self, client):
        """Dashboard summary should return a safe empty payload instead of 500."""

        failing_session = AsyncMock()
        failing_session.execute.side_effect = OSError("dns lookup failed")

        async def override_db():
            yield failing_session

        app.dependency_overrides[get_db_session] = override_db

        response = await client.get("/api/v1/dashboard/summary")

        assert response.status_code == 200
        payload = response.json()
        assert payload["active_incidents"] == 0
        assert payload["incidents_detected_today"] == 0
        assert payload["incidents_resolved_today"] == 0
        assert payload["recent_incident_days"]

    @pytest.mark.asyncio
    async def test_dashboard_summary_handles_naive_datetimes(self, client):
        """Dashboard summary should tolerate legacy naive DB timestamps."""

        now = datetime.utcnow()
        naive_incident = make_incident()
        naive_incident.created_at = now
        naive_incident.updated_at = now

        class FakeScalars:
            def all(self):
                return [naive_incident]

        class FakeResult:
            def scalars(self):
                return FakeScalars()

        session = AsyncMock()
        session.execute.return_value = FakeResult()

        async def override_db():
            yield session

        app.dependency_overrides[get_db_session] = override_db

        response = await client.get("/api/v1/dashboard/summary")

        assert response.status_code == 200
        payload = response.json()
        assert payload["active_incidents"] == 1
        assert payload["incidents_detected_today"] == 1
