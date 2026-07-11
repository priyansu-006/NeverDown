"""Dashboard summary endpoints."""

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from config.logging_config import get_logger
from database.connection import get_db_session
from database.models import IncidentORM
from models.incident import IncidentStatus
from models.system import DailyIncidentMetric, DashboardSummaryResponse
from services.runtime_state import store
from sqlalchemy import select

router = APIRouter()
logger = get_logger(__name__)


def _as_utc(value: datetime) -> datetime:
    """Normalize database timestamps so aware/naive values can be compared safely."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)

ACTIVE_STATUSES = {
    IncidentStatus.PENDING,
    IncidentStatus.MONITORING,
    IncidentStatus.PROCESSING,
    IncidentStatus.SANITIZING,
    IncidentStatus.DETECTING,
    IncidentStatus.ANALYZING,
    IncidentStatus.REASONING,
    IncidentStatus.VERIFYING,
    IncidentStatus.CREATING_PR,
    IncidentStatus.REFINING,
    IncidentStatus.RETRYING,
}

ACTIVE_AGENT_COUNT_BY_STATUS = {
    IncidentStatus.PENDING: 0,
    IncidentStatus.MONITORING: 0,
    IncidentStatus.PROCESSING: 1,
    IncidentStatus.SANITIZING: 1,
    IncidentStatus.DETECTING: 1,
    IncidentStatus.ANALYZING: 2,
    IncidentStatus.REASONING: 3,
    IncidentStatus.VERIFYING: 4,
    IncidentStatus.CREATING_PR: 5,
    IncidentStatus.PR_CREATED: 1,
    IncidentStatus.AWAITING_REVIEW: 1,
    IncidentStatus.REFINING: 3,
    IncidentStatus.RESOLVED: 0,
    IncidentStatus.COMPLETED: 0,
    IncidentStatus.FAILED: 0,
    IncidentStatus.RETRYING: 1,
}


@router.get("/dashboard/summary", response_model=DashboardSummaryResponse)
async def get_dashboard_summary(
    db: AsyncSession = Depends(get_db_session),
) -> DashboardSummaryResponse:
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    seven_days_ago = today_start - timedelta(days=6)

    try:
        result = await db.execute(select(IncidentORM))
        incidents: List[IncidentORM] = list(result.scalars().all())
    except Exception as exc:
        logger.warning("Dashboard summary falling back because database query failed", error=str(exc))
        incidents = []

    active_incidents = sum(1 for incident in incidents if incident.status in ACTIVE_STATUSES)
    incidents_detected_today = sum(1 for incident in incidents if _as_utc(incident.created_at) >= today_start)
    incidents_resolved_today = sum(
        1
        for incident in incidents
        if incident.status == IncidentStatus.RESOLVED and _as_utc(incident.updated_at) >= today_start
    )

    terminal_today = [
        incident for incident in incidents
        if _as_utc(incident.created_at) >= today_start
        and incident.status in {IncidentStatus.RESOLVED, IncidentStatus.COMPLETED, IncidentStatus.FAILED}
    ]
    successful_today = sum(1 for incident in terminal_today if incident.status in {IncidentStatus.RESOLVED, IncidentStatus.COMPLETED})
    auto_fix_rate = round((successful_today / len(terminal_today)) * 100, 1) if terminal_today else None

    by_day = defaultdict(lambda: {"incidents_detected": 0, "incidents_resolved": 0})
    for incident in incidents:
        created_at = _as_utc(incident.created_at)
        updated_at = _as_utc(incident.updated_at)
        if created_at < seven_days_ago and updated_at < seven_days_ago:
            continue
        created_day = created_at.date()
        if created_day >= seven_days_ago.date():
            by_day[created_day]["incidents_detected"] += 1
        if incident.status in {IncidentStatus.RESOLVED, IncidentStatus.COMPLETED}:
            resolved_day = updated_at.date()
            if resolved_day >= seven_days_ago.date():
                by_day[resolved_day]["incidents_resolved"] += 1

    recent_days = []
    for offset in range(7):
        current_day = seven_days_ago.date() + timedelta(days=offset)
        metrics = by_day[current_day]
        recent_days.append(
            DailyIncidentMetric(
                date=current_day,
                incidents_detected=metrics["incidents_detected"],
                incidents_resolved=metrics["incidents_resolved"],
            )
        )

    settings_state = store.load()
    agents_halted = settings_state["settings"]["agents_halted"]
    active_agent_count = 0 if agents_halted else sum(
        ACTIVE_AGENT_COUNT_BY_STATUS.get(incident.status, 0) for incident in incidents if incident.status in ACTIVE_STATUSES
    )

    return DashboardSummaryResponse(
        generated_at=now,
        active_incidents=active_incidents,
        incidents_detected_today=incidents_detected_today,
        incidents_resolved_today=incidents_resolved_today,
        auto_fix_rate=auto_fix_rate,
        active_agent_count=active_agent_count,
        recent_incident_days=recent_days,
    )
