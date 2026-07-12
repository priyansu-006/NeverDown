"""System health endpoints for operational UI."""

from datetime import datetime, timezone

from fastapi import APIRouter

from config.settings import get_settings
from database.connection import check_db_connection
from models.system import HealthComponent, SystemHealthResponse
from services.runtime_state import store

router = APIRouter()


@router.get("/system/health", response_model=SystemHealthResponse)
async def get_system_health() -> SystemHealthResponse:
    settings = get_settings()
    db_healthy = await check_db_connection()
    runtime = store.load()
    github_connected = bool(runtime["integrations"]["github"].get("token"))
    llm_configured = bool(runtime["settings"]["llm"].get("api_key"))

    components = [
        HealthComponent(
            name="api",
            status="healthy",
            detail="API process is running",
        ),
        HealthComponent(
            name="database",
            status="healthy" if db_healthy else "unhealthy",
            detail="Database connection ready" if db_healthy else "Database connection failed",
        ),
        HealthComponent(
            name="github",
            status="healthy" if github_connected else "degraded",
            detail="GitHub token configured" if github_connected else "GitHub token not configured",
        ),
        HealthComponent(
            name="llm",
            status="healthy" if llm_configured else "degraded",
            detail="LLM provider configured" if llm_configured else "LLM API key not configured",
        ),
    ]

    if any(component.status == "unhealthy" for component in components):
        status = "unhealthy"
    elif any(component.status == "degraded" for component in components):
        status = "degraded"
    else:
        status = "healthy"

    return SystemHealthResponse(
        status=status,
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        checked_at=datetime.now(timezone.utc),
        components=components,
    )
