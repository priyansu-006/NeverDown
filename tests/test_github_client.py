"""Tests for the GitHub client helpers."""

import pytest

import agents.agent_4_publisher.github_client as github_module
from agents.agent_4_publisher.github_client import GitHubClient
from core.exceptions import GitHubAPIError


@pytest.mark.parametrize(
    "repo_url,expected",
    [
        ("https://github.com/acme/my.repo", ("acme", "my.repo")),
        ("https://github.com/acme/my.repo.git", ("acme", "my.repo")),
        ("https://github.com/acme/my.repo/tree/main", ("acme", "my.repo")),
        ("git@github.com:acme/my.repo.git", ("acme", "my.repo")),
        ("acme/my.repo", ("acme", "my.repo")),
        ("acme/my.repo.git", ("acme", "my.repo")),
    ],
)
def test_parse_repo_url_supports_dotted_repo_names(repo_url, expected):
    client = GitHubClient(token="test-token")

    assert client.parse_repo_url(repo_url) == expected


def test_parse_repo_url_rejects_invalid_values():
    client = GitHubClient(token="test-token")

    with pytest.raises(ValueError):
        client.parse_repo_url("not-a-github-repo")


class _FakeResponse:
    def __init__(self, status_code, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload
        self.text = text

    def json(self):
        return self._payload


class _FakeAsyncClient:
    def __init__(self, responses):
        self.responses = responses
        self.calls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def get(self, url, headers=None, params=None):
        self.calls.append(("get", url))
        return self.responses.pop(0)

    async def post(self, url, headers=None, json=None):
        self.calls.append(("post", url, json))
        return self.responses.pop(0)

    async def patch(self, url, headers=None, json=None):
        self.calls.append(("patch", url, json))
        return self.responses.pop(0)


@pytest.mark.asyncio
async def test_create_webhook_updates_existing_hook(monkeypatch):
    webhook_url = "http://localhost:8000/api/v1/webhooks/github"
    first_client = _FakeAsyncClient(
        [
            _FakeResponse(200, {"full_name": "acme/repo"}),
            _FakeResponse(422, {"message": "Validation Failed"}, text='{"message":"Validation Failed"}'),
            _FakeResponse(200, [{"id": 99, "config": {"url": webhook_url}}]),
        ]
    )
    second_client = _FakeAsyncClient(
        [
            _FakeResponse(200, {"id": 99, "config": {"url": webhook_url}, "active": True}),
        ]
    )

    clients = [first_client, second_client]

    def fake_async_client(*args, **kwargs):
        return clients.pop(0)

    monkeypatch.setattr(github_module.httpx, "AsyncClient", fake_async_client)

    client = GitHubClient(token="test-token")
    result = await client.create_webhook("acme", "repo", webhook_url, "secret")

    assert result["id"] == 99
    assert first_client.calls[0][0] == "get"
    assert first_client.calls[1][0] == "post"
    assert first_client.calls[2][0] == "get"
    assert second_client.calls[0][0] == "patch"


@pytest.mark.asyncio
async def test_create_webhook_surfaces_repo_access_404(monkeypatch):
    first_client = _FakeAsyncClient(
        [
            _FakeResponse(404, {"message": "Not Found"}, text='{"message":"Not Found"}'),
        ]
    )

    monkeypatch.setattr(github_module.httpx, "AsyncClient", lambda *args, **kwargs: first_client)

    client = GitHubClient(token="test-token")

    with pytest.raises(GitHubAPIError) as exc_info:
        await client.create_webhook("acme", "missing", "http://localhost/webhooks/github", "secret")

    assert exc_info.value.status_code == 404
