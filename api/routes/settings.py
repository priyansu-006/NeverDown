"""Persisted operational settings and integration status."""

from fastapi import APIRouter, HTTPException

from config.settings import get_settings
from models.system import IntegrationsStatusResponse, SettingsResponse, SettingsUpdateRequest
from services.runtime_state import store

router = APIRouter()


@router.get("/settings", response_model=SettingsResponse)
async def get_settings_payload() -> SettingsResponse:
    return SettingsResponse.model_validate(store.public_settings())


@router.patch("/settings", response_model=SettingsResponse)
async def update_settings_payload(payload: SettingsUpdateRequest) -> SettingsResponse:
    updates = {}
    if payload.agents_halted is not None:
        updates["agents_halted"] = payload.agents_halted
    if payload.backend_public_url is not None:
        temp_settings = get_settings().model_copy(update={"BACKEND_PUBLIC_URL": payload.backend_public_url})
        try:
            updates["backend_public_url"] = temp_settings.webhook_public_origin()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    llm_updates = {}
    if payload.llm_provider is not None:
        llm_updates["provider"] = payload.llm_provider
    if payload.llm_api_key is not None:
        llm_updates["api_key"] = payload.llm_api_key
    if payload.llm_model is not None:
        llm_updates["model"] = payload.llm_model
    if payload.llm_max_tokens is not None:
        llm_updates["max_tokens"] = payload.llm_max_tokens
    if payload.llm_temperature is not None:
        llm_updates["temperature"] = payload.llm_temperature
    if payload.prompt_overlay is not None:
        llm_updates["prompt_overlay"] = payload.prompt_overlay
    if llm_updates:
        updates["llm"] = llm_updates

    policy_updates = {}
    if payload.auto_approve_low_risk_patches is not None:
        policy_updates["auto_approve_low_risk_patches"] = payload.auto_approve_low_risk_patches
    if payload.require_manual_review_for_database_changes is not None:
        policy_updates["require_manual_review_for_database_changes"] = payload.require_manual_review_for_database_changes
    if payload.alert_on_critical_failures is not None:
        policy_updates["alert_on_critical_failures"] = payload.alert_on_critical_failures
    if policy_updates:
        updates["policies"] = policy_updates

    if updates:
        store.update_settings(updates)
    if payload.github_token is not None or payload.github_username is not None:
        store.update_github_auth(payload.github_token, payload.github_username)
    get_settings.cache_clear()

    return SettingsResponse.model_validate(store.public_settings())


@router.get("/integrations/status", response_model=IntegrationsStatusResponse)
async def get_integrations_status() -> IntegrationsStatusResponse:
    return IntegrationsStatusResponse.model_validate(store.public_integrations())
