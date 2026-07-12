from datetime import datetime
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from typing import Dict, Any, List, Optional

from config.settings import get_settings, Settings
from agents.agent_4_publisher.github_client import GitHubClient
from core.exceptions import GitHubAPIError
from services.runtime_state import store

router = APIRouter(tags=["integrations"])


class ConnectRepoRequest(BaseModel):
    repo_url: str


@router.post("/github/webhook")
async def setup_github_webhook(
    request: ConnectRepoRequest,
    settings: Settings = Depends(get_settings)
) -> Dict[str, Any]:
    """
    Programmatically setup a GitHub webhook for a target repository.
    The webhook URL is hardcoded to the production NeverDown backend for reliability.
    """
    token = settings.GITHUB_TOKEN.get_secret_value() if settings.GITHUB_TOKEN else None
    client = GitHubClient(token=token)
    
    try:
        # Parse owner and repo
        owner, repo = client.parse_repo_url(request.repo_url)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
        
    if not token:
        raise HTTPException(
            status_code=400,
            detail="GitHub token is not configured on the backend. Add a token in Settings before connecting a repository.",
        )

    if not settings.GITHUB_WEBHOOK_SECRET:
        raise HTTPException(status_code=500, detail="GITHUB_WEBHOOK_SECRET is not configured on the backend.")

    secret = settings.GITHUB_WEBHOOK_SECRET.get_secret_value()
    try:
        base_url = settings.backend_public_origin()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    webhook_url = f"{base_url}{settings.API_PREFIX}/webhooks/github"
    
    try:
        result = await client.create_webhook(
            owner=owner,
            repo=repo,
            webhook_url=webhook_url,
            secret=secret
        )
        store.add_monitored_repository(
            {
                "repo_url": request.repo_url,
                "owner": owner,
                "name": repo,
                "webhook_configured": True,
                "connected_at": datetime.utcnow().isoformat(),
            }
        )
        return {
            "status": "success",
            "message": f"Webhook successfully configured for {owner}/{repo}",
            "data": result
        }
    except GitHubAPIError as e:
        raise HTTPException(status_code=e.status_code or 500, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to setup webhook: {str(e)}")


class ListReposResponse(BaseModel):
    repos: List[Dict[str, Any]]


@router.get("/github/repos", response_model=ListReposResponse)
async def list_user_repositories(
    settings: Settings = Depends(get_settings),
    repo_url: Optional[str] = Query(default=None, description="Specific repository URL to filter"),
) -> ListReposResponse:
    """Return the list of repositories the authenticated user can access.
    If `repo_url` is provided, returns only that repository if the user has access.
    """
    token = settings.GITHUB_TOKEN.get_secret_value() if settings.GITHUB_TOKEN else None
    client = GitHubClient(token=token)
    repos = await client.list_user_repos()
    if repo_url:
        try:
            owner, repo = client.parse_repo_url(repo_url)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        filtered = [r for r in repos if r.get("owner", {}).get("login") == owner and r.get("name") == repo]
        return ListReposResponse(repos=filtered)
    return ListReposResponse(repos=repos)
from fastapi import APIRouter, HTTPException, Depends, Query
from typing import Optional, List, Dict, Any
from pydantic import BaseModel

# Existing imports remain

# New endpoint to guide user after authentication

@router.get("/github/select")
async def select_repository_prompt(settings: Settings = Depends(get_settings)) -> Dict[str, Any]:
    """Prompt user to choose between accessing a specific repository or all repositories.
    Returns URLs that the frontend can direct the user to.
    """
    base = "/github/repos"
    return {
        "message": "Select repository access",
        "options": {
            "all": base,
            "specific": f"{base}?repo_url=REPO_URL_HERE"
        }
    }


# Endpoint to disconnect GitHub integration
@router.post("/github/disconnect")
async def disconnect_github(settings: Settings = Depends(get_settings)) -> Dict[str, Any]:
    """Remove stored GitHub credentials and monitored repositories.
    
    The frontend can call this to allow the user to sign out / disconnect.
    """
    store.reset_github_integration()
    return {"status": "disconnected", "message": "GitHub integration has been removed."}
