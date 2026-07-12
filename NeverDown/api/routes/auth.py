from typing import Optional
from urllib.parse import urlencode
from uuid import uuid4

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import RedirectResponse

from config.logging_config import get_logger
from config.settings import get_settings
from services.runtime_state import store

router = APIRouter()
logger = get_logger(__name__)

GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
GITHUB_USER_URL = "https://api.github.com/user"
GITHUB_STATE_COOKIE = "neverdown_github_oauth_state"
GITHUB_NEXT_COOKIE = "neverdown_github_oauth_next"
COOKIE_MAX_AGE_SECONDS = 600


def _normalize_next_path(next_path: Optional[str]) -> str:
    """Keep frontend redirects on local app routes only."""
    if not next_path:
        return "/dashboard"
    if not next_path.startswith("/") or next_path.startswith("//"):
        return "/dashboard"
    return next_path


def _build_frontend_redirect_url(settings, next_path: str, status: str, username: Optional[str] = None, message: Optional[str] = None) -> str:
    """Build the frontend completion URL with non-sensitive status parameters."""
    query_params = {"github": status}
    if username:
        query_params["github_user"] = username
    if message:
        query_params["github_message"] = message
    return f"{settings.frontend_origin()}{next_path}?{urlencode(query_params)}"


def _redirect_with_cleared_oauth_cookies(url: str) -> RedirectResponse:
    """Clear transient OAuth cookies before returning to the frontend."""
    response = RedirectResponse(url=url, status_code=303)
    response.delete_cookie(GITHUB_STATE_COOKIE, path="/")
    response.delete_cookie(GITHUB_NEXT_COOKIE, path="/")
    return response


@router.get("/test")
async def test_route():
    """Test endpoint to verify router is registered."""
    return {"status": "auth router working"}


@router.get("/github/login")
async def github_login(next: Optional[str] = Query(default="/dashboard")):
    """Initiate GitHub OAuth flow."""
    settings = get_settings()
    client_id = settings.GITHUB_CLIENT_ID
    if not client_id:
        logger.error("GitHub Client ID not configured")
        raise HTTPException(status_code=500, detail="GitHub Client ID not configured")

    state = str(uuid4())
    next_path = _normalize_next_path(next)
    scopes = "repo,user"
    redirect_uri = settings.github_oauth_redirect_uri()
    logger.info("Initiating GitHub OAuth", redirect_uri=redirect_uri, next_path=next_path)

    auth_url = (
        f"{GITHUB_AUTHORIZE_URL}"
        f"?client_id={client_id}"
        f"&redirect_uri={redirect_uri}"
        f"&scope={scopes}"
        f"&state={state}"
    )

    response = RedirectResponse(url=auth_url, status_code=307)
    response.set_cookie(GITHUB_STATE_COOKIE, state, httponly=True, max_age=COOKIE_MAX_AGE_SECONDS, path="/", samesite="lax")
    response.set_cookie(GITHUB_NEXT_COOKIE, next_path, httponly=True, max_age=COOKIE_MAX_AGE_SECONDS, path="/", samesite="lax")
    return response


@router.get("/github/callback")
async def github_callback(
    request: Request,
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
    error_description: Optional[str] = None,
):
    """Handle GitHub OAuth callback."""
    settings = get_settings()
    next_path = _normalize_next_path(request.cookies.get(GITHUB_NEXT_COOKIE))
    stored_state = request.cookies.get(GITHUB_STATE_COOKIE)

    if error:
        message = error_description or error.replace("_", " ")
        logger.warning("GitHub OAuth denied or failed", error=error, message=message)
        return _redirect_with_cleared_oauth_cookies(
            _build_frontend_redirect_url(settings, next_path, "error", message=message)
        )

    if not code or not state:
        logger.error("GitHub callback missing code or state")
        return _redirect_with_cleared_oauth_cookies(
            _build_frontend_redirect_url(settings, next_path, "error", message="Missing GitHub OAuth code or state.")
        )

    if not stored_state or stored_state != state:
        logger.error("GitHub OAuth state mismatch", stored_state=bool(stored_state))
        return _redirect_with_cleared_oauth_cookies(
            _build_frontend_redirect_url(settings, next_path, "error", message="GitHub OAuth session expired. Please try again.")
        )

    logger.info("Received GitHub callback", code=code[:8] + "...")
    client_id = settings.GITHUB_CLIENT_ID
    client_secret = settings.GITHUB_CLIENT_SECRET

    if not client_id or not client_secret:
        logger.error("GitHub Credentials not configured in callback")
        raise HTTPException(status_code=500, detail="GitHub Credentials not configured")

    async with httpx.AsyncClient() as client:
        token_response = await client.post(
            GITHUB_TOKEN_URL,
            headers={"Accept": "application/json"},
            data={
                "client_id": client_id,
                "client_secret": client_secret.get_secret_value(),
                "code": code,
                "redirect_uri": settings.github_oauth_redirect_uri(),
                "state": state,
            },
        )

        if token_response.status_code != 200:
            logger.error("Failed to get access token", response=token_response.text)
            return _redirect_with_cleared_oauth_cookies(
                _build_frontend_redirect_url(settings, next_path, "error", message="Failed to retrieve GitHub access token.")
            )

        token_data = token_response.json()
        if "error" in token_data:
            logger.error("GitHub token error", error=token_data)
            return _redirect_with_cleared_oauth_cookies(
                _build_frontend_redirect_url(
                    settings,
                    next_path,
                    "error",
                    message=token_data.get("error_description") or "GitHub OAuth exchange failed.",
                )
            )

        access_token = token_data.get("access_token")
        if not access_token:
            logger.error("No access token in response", response=token_data)
            return _redirect_with_cleared_oauth_cookies(
                _build_frontend_redirect_url(settings, next_path, "error", message="GitHub did not return an access token.")
            )

        user_response = await client.get(
            GITHUB_USER_URL,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/vnd.github+json",
            },
        )
        
        username = "unknown"
        if user_response.status_code == 200:
            user_data = user_response.json()
            username = user_data.get("login")
            logger.info("GitHub user connected", username=username)
        else:
            logger.warning("Failed to get user info", status=user_response.status_code)

    store.update_github_auth(access_token, username)
    get_settings.cache_clear()

    response = _redirect_with_cleared_oauth_cookies(
        _build_frontend_redirect_url(settings, next_path, "connected", username=username)
    )
    # Set the session cookie so the browser is authenticated for dashboard actions
    response.set_cookie(
        "neverdown_app_session",
        "active",
        httponly=True,
        max_age=86400 * 7,  # 7 days
        path="/",
        samesite="lax",
    )
    return response
