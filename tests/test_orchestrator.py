"""Tests for the incident orchestration pipeline."""

from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, call, patch
from uuid import uuid4

import pytest

from agents.agent_0_sanitizer.sanitizer import SanitizeOutput
from agents.base_agent import AgentResult
from config.settings import get_settings
from models.analysis import (
    DetectiveReport,
    ErrorInfo,
    FailureCategory,
    SanitizationReport,
    SuspectedFile,
)
from models.incident import IncidentStatus
from models.patch import FileChange, Patch, ReasonerOutput
from models.pull_request import PRStatus, PullRequest
from models.verification import VerificationResult, VerificationStatus
from services.event_bus import PipelineEvent
from services.orchestrator import OrchestrationContext, Orchestrator


@pytest.fixture(autouse=True)
def clear_settings_cache():
    """Keep cached settings from leaking between tests."""
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_process_incident_runs_complete_orchestration_pipeline():
    """The orchestrator should progress through every stage and finish with a PR."""
    incident_id = uuid4()

    incident_repo = AsyncMock()
    patch_repo = AsyncMock()
    audit_repo = AsyncMock()
    orchestrator = Orchestrator(incident_repo, patch_repo, audit_repo)

    context = OrchestrationContext(
        incident_id=incident_id,
        repo_url="https://github.com/test/repo",
        logs="Traceback: database connection failed",
        ci_output="Traceback: database connection failed",
    )

    sanitization_report = SanitizationReport(
        incident_id=incident_id,
        sanitized_repo_path="/tmp/sanitized-repo",
        total_files_scanned=4,
        total_secrets_found=0,
    )
    detective_report = DetectiveReport(
        incident_id=incident_id,
        errors=[
            ErrorInfo(
                error_type="DatabaseError",
                message="connection failed",
                file_path="api/routes/settings.py",
                line_number=42,
            )
        ],
        failure_category=FailureCategory.CONNECTION_ERROR,
        suspected_files=[
            SuspectedFile(
                path="api/routes/settings.py",
                confidence=0.92,
                line_numbers=[42],
                evidence=["Database URL is invalid"],
            )
        ],
        overall_confidence=0.92,
    )
    generated_patch = Patch(
        incident_id=incident_id,
        diff="diff --git a/config.py b/config.py\n+fix = True\n",
        reasoning="Use the hosted database connection string.",
        confidence=0.9,
        assumptions=["Supabase credentials are configured"],
        files_changed=[
            FileChange(
                path="config.py",
                action="modify",
                additions=1,
                deletions=0,
                hunks=["@@ -1 +1 @@\n-fix = False\n+fix = True"],
            )
        ],
    )
    saved_patch = generated_patch.model_copy(update={"id": uuid4()})
    reasoner_output = ReasonerOutput(
        incident_id=incident_id,
        patch=generated_patch,
        root_cause_summary="Database health used the wrong connection settings",
        detailed_explanation="The frontend reported the database as unhealthy because the API was using an invalid connection string.",
        confidence=0.9,
        assumptions=["The health check should point at Supabase"],
        alternative_fixes=["Retry with fallback credentials"],
        risk_assessment="Low risk configuration-only change",
        token_usage={"input": 123, "output": 456},
        llm_model="test-model",
        duration_ms=1200,
    )
    reasoner_analysis_output = reasoner_output.model_dump(mode="json")
    verification_result = VerificationResult(
        incident_id=incident_id,
        patch_id=saved_patch.id,
        status=VerificationStatus.PASSED,
        tests_passed=3,
        tests_failed=0,
        tests_run=[],
    )
    pull_request = PullRequest(
        incident_id=incident_id,
        patch_id=saved_patch.id,
        verification_id=uuid4(),
        pr_number=17,
        pr_url="https://github.com/test/repo/pull/17",
        branch_name="neverdown/fix-db-health",
        title="[NeverDown] Fix database health checks",
        status=PRStatus.OPEN,
    )

    orchestrator.git_service = MagicMock()
    orchestrator.git_service.clone_repository = AsyncMock(
        return_value=SimpleNamespace(success=True, path="/tmp/original-repo", error=None)
    )
    orchestrator.sanitizer.run = AsyncMock(
        return_value=AgentResult.ok(
            SanitizeOutput(
                sanitized_repo_path="/tmp/sanitized-repo",
                report=sanitization_report,
            ),
            duration_ms=100,
        )
    )
    orchestrator.detective.run = AsyncMock(
        return_value=AgentResult.ok(
            SimpleNamespace(report=detective_report),
            duration_ms=200,
        )
    )
    orchestrator.reasoner.run = AsyncMock(
        return_value=AgentResult.ok(
            SimpleNamespace(output=reasoner_output),
            duration_ms=300,
        )
    )
    orchestrator.verifier.run = AsyncMock(
        return_value=AgentResult.ok(
            SimpleNamespace(result=verification_result),
            duration_ms=400,
        )
    )
    orchestrator.publisher.run = AsyncMock(
        return_value=AgentResult.ok(
            pull_request,
            duration_ms=500,
        )
    )
    orchestrator._update_status = AsyncMock()
    orchestrator._publish_event = AsyncMock()
    orchestrator._cleanup = AsyncMock()

    temp_session = AsyncMock()
    temp_patch_repo = AsyncMock()
    temp_patch_repo.create.return_value = saved_patch
    temp_incident_repo = AsyncMock()

    @asynccontextmanager
    async def fake_get_session():
        yield temp_session

    with patch("database.connection.get_session", fake_get_session):
        with patch(
            "services.orchestrator.PatchRepository",
            return_value=temp_patch_repo,
        ) as patch_repo_cls:
            with patch(
                "services.orchestrator.IncidentRepository",
                return_value=temp_incident_repo,
            ) as incident_repo_cls:
                success = await orchestrator.process_incident(context)

    assert success is True
    assert context.original_repo_path == "/tmp/original-repo"
    assert context.sanitized_repo_path == "/tmp/sanitized-repo"
    assert context.sanitization_report == sanitization_report
    assert context.detective_report == detective_report
    assert context.reasoner_output == reasoner_output
    assert context.reasoner_output.patch == saved_patch
    assert context.verification_result == verification_result
    assert context.pull_request == pull_request

    orchestrator.git_service.clone_repository.assert_awaited_once_with(
        "https://github.com/test/repo",
        str(incident_id),
    )
    orchestrator.sanitizer.run.assert_awaited_once()
    orchestrator.detective.run.assert_awaited_once()
    orchestrator.reasoner.run.assert_awaited_once()
    orchestrator.verifier.run.assert_awaited_once()
    orchestrator.publisher.run.assert_awaited_once()

    assert incident_repo.save_analysis.await_args_list == [
        call(
            incident_id=incident_id,
            agent="detective",
            output=detective_report.model_dump(mode="json"),
            duration_ms=200,
        ),
        call(
            incident_id=incident_id,
            agent="reasoner",
            output=reasoner_analysis_output,
            duration_ms=300,
        ),
    ]

    assert patch_repo_cls.call_count == 2
    patch_repo_cls.assert_has_calls([call(temp_session), call(temp_session)])
    temp_patch_repo.create.assert_awaited_once_with(generated_patch)
    temp_patch_repo.mark_verified.assert_awaited_once_with(saved_patch.id, verified=True)

    assert incident_repo_cls.call_count == 1
    incident_repo_cls.assert_called_once_with(temp_session)
    temp_incident_repo.set_pr_branch.assert_awaited_once_with(
        incident_id,
        "neverdown/fix-db-health",
    )
    temp_incident_repo.set_pr_url.assert_awaited_once_with(
        incident_id,
        "https://github.com/test/repo/pull/17",
    )
    assert temp_session.commit.await_count == 3

    orchestrator._update_status.assert_has_awaits(
        [
            call(incident_id, IncidentStatus.PROCESSING, "Starting incident processing"),
            call(incident_id, IncidentStatus.PROCESSING, "Cloning repository"),
            call(incident_id, IncidentStatus.SANITIZING, "Sanitizing repository"),
            call(incident_id, IncidentStatus.DETECTING, "Analyzing failure"),
            call(incident_id, IncidentStatus.REASONING, "Generating fix with LLM"),
            call(incident_id, IncidentStatus.VERIFYING, "Verifying fix in sandbox"),
            call(incident_id, IncidentStatus.CREATING_PR, "Creating pull request"),
            call(
                incident_id,
                IncidentStatus.AWAITING_REVIEW,
                "PR created: https://github.com/test/repo/pull/17 - awaiting human review",
            ),
        ]
    )
    orchestrator._publish_event.assert_awaited_once_with(
        incident_id,
        PipelineEvent.PIPELINE_COMPLETE,
        IncidentStatus.AWAITING_REVIEW.value,
        "Pipeline completed successfully",
    )
    orchestrator._cleanup.assert_awaited_once_with(context)
