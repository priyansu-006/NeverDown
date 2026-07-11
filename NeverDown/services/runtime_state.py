"""Lightweight persisted runtime state for frontend-backed configuration."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

from config.settings import get_settings


def _secret_value(secret: Any) -> Optional[str]:
    if secret is None:
        return None
    if hasattr(secret, "get_secret_value"):
        return secret.get_secret_value()
    return str(secret)


def _mask_secret(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:4]}{'*' * (len(value) - 8)}{value[-4:]}"


@dataclass
class RuntimeStateStore:
    path: Path

    def _default_state(self) -> Dict[str, Any]:
        settings = get_settings()
        github_token = _secret_value(settings.GITHUB_TOKEN)
        llm_api_key = _secret_value(settings.LLM_API_KEY)
        return {
            "integrations": {
                "github": {
                    "token": github_token,
                    "username": None,
                    "monitored_repositories": [],
                },
            },
            "settings": {
                "agents_halted": settings.AGENTS_HALTED,
                "llm": {
                    "provider": settings.LLM_PROVIDER,
                    "api_key": llm_api_key,
                    "model": settings.LLM_MODEL,
                    "max_tokens": settings.LLM_MAX_TOKENS,
                    "temperature": settings.LLM_TEMPERATURE,
                    "prompt_overlay": None,
                },
                "policies": {
                    "auto_approve_low_risk_patches": False,
                    "require_manual_review_for_database_changes": True,
                    "alert_on_critical_failures": False,
                },
            },
        }

    def load(self) -> Dict[str, Any]:
        if not self.path.exists():
            state = self._default_state()
            self.save(state)
            return state

        with self.path.open("r", encoding="utf-8") as handle:
            state = json.load(handle)

        merged = self._default_state()
        _deep_merge(merged, state)
        return merged

    def save(self, state: Dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("w", encoding="utf-8") as handle:
            json.dump(state, handle, indent=2, sort_keys=True)

    def update_settings(self, updates: Dict[str, Any]) -> Dict[str, Any]:
        state = self.load()
        _deep_merge(state["settings"], updates)
        self.save(state)
        return state

    def update_github_auth(self, token: Optional[str], username: Optional[str]) -> Dict[str, Any]:
        state = self.load()
        github = state["integrations"]["github"]
        if token is not None:
            github["token"] = token
        if username is not None:
            github["username"] = username
        self.save(state)
        return state

    def add_monitored_repository(self, repository: Dict[str, Any]) -> Dict[str, Any]:
        state = self.load()
        repos: List[Dict[str, Any]] = state["integrations"]["github"]["monitored_repositories"]
        existing_index = next((idx for idx, item in enumerate(repos) if item.get("repo_url") == repository.get("repo_url")), None)
        if existing_index is None:
            repos.append(repository)
        else:
            repos[existing_index] = {**repos[existing_index], **repository}
        self.save(state)
        return state

    def public_settings(self) -> Dict[str, Any]:
        state = self.load()
        github = state["integrations"]["github"]
        llm = state["settings"]["llm"]
        return {
            "agents_halted": state["settings"]["agents_halted"],
            "github": {
                "connected": bool(github.get("token")),
                "username": github.get("username"),
                "token_masked": _mask_secret(github.get("token")),
            },
            "llm": {
                "provider": llm["provider"],
                "api_key_masked": _mask_secret(llm.get("api_key")),
                "model": llm["model"],
                "max_tokens": llm["max_tokens"],
                "temperature": llm["temperature"],
                "prompt_overlay": llm.get("prompt_overlay"),
            },
            "policies": state["settings"]["policies"],
        }

    def public_integrations(self) -> Dict[str, Any]:
        state = self.load()
        github = state["integrations"]["github"]
        return {
            "github": {
                "connected": bool(github.get("token")),
                "username": github.get("username"),
                "token_masked": _mask_secret(github.get("token")),
                "monitored_repositories": github.get("monitored_repositories", []),
            },
        }


def _deep_merge(target: Dict[str, Any], source: Dict[str, Any]) -> None:
    for key, value in source.items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            _deep_merge(target[key], value)
        else:
            target[key] = value


store = RuntimeStateStore(Path(".runtime/frontend_state.json"))
