"""API models for frontend operational data."""

from datetime import date, datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field


class DailyIncidentMetric(BaseModel):
    date: date
    incidents_detected: int
    incidents_resolved: int


class DashboardSummaryResponse(BaseModel):
    generated_at: datetime
    active_incidents: int
    incidents_detected_today: int
    incidents_resolved_today: int
    auto_fix_rate: Optional[float] = None
    active_agent_count: int
    recent_incident_days: List[DailyIncidentMetric] = Field(default_factory=list)


class HealthComponent(BaseModel):
    name: str
    status: Literal["healthy", "degraded", "unhealthy", "unknown"]
    detail: Optional[str] = None


class SystemHealthResponse(BaseModel):
    status: Literal["healthy", "degraded", "unhealthy"]
    service: str
    version: str
    checked_at: datetime
    components: List[HealthComponent]


class MonitoredRepository(BaseModel):
    repo_url: str
    owner: Optional[str] = None
    name: Optional[str] = None
    webhook_configured: bool = False
    connected_at: Optional[datetime] = None


class IntegrationsStatusResponse(BaseModel):
    github: Dict[str, object]


class LLMSettings(BaseModel):
    provider: str
    model: str
    max_tokens: int
    temperature: float
    prompt_overlay: Optional[str] = None
    api_key_masked: Optional[str] = None


class PolicySettings(BaseModel):
    auto_approve_low_risk_patches: bool
    require_manual_review_for_database_changes: bool
    alert_on_critical_failures: bool


class SettingsResponse(BaseModel):
    agents_halted: bool
    github: Dict[str, object]
    llm: LLMSettings
    policies: PolicySettings
    backend_public_url: Optional[str] = None


class SettingsUpdateRequest(BaseModel):
    agents_halted: Optional[bool] = None
    backend_public_url: Optional[str] = None
    github_token: Optional[str] = None
    github_username: Optional[str] = None
    llm_provider: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_model: Optional[str] = None
    llm_max_tokens: Optional[int] = None
    llm_temperature: Optional[float] = None
    prompt_overlay: Optional[str] = None
    auto_approve_low_risk_patches: Optional[bool] = None
    require_manual_review_for_database_changes: Optional[bool] = None
    alert_on_critical_failures: Optional[bool] = None
