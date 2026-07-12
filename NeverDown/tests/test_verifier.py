"""Tests for the Verifier agent and Sandbox runner."""

import asyncio
import os
import shutil
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch
import pytest

from agents.agent_3_verifier.verifier import VerifierAgent
from agents.agent_3_verifier.sandbox_runner import SandboxRunner, SandboxResult
from models.patch import Patch, FileChange


@pytest.fixture
def temp_repo():
    """Create a temporary repository directory."""
    temp_dir = tempfile.mkdtemp()
    yield Path(temp_dir)
    shutil.rmtree(temp_dir, ignore_errors=True)


@pytest.fixture
def verifier():
    """Create a VerifierAgent instance."""
    return VerifierAgent()


def test_calculate_lockfile_hash(verifier, temp_repo):
    """Should calculate unique hash for lockfiles and reflect changes."""
    # No lockfiles
    hash_empty = verifier._calculate_lockfile_hash(temp_repo)
    assert hash_empty == "no-lockfiles"

    # Create requirements.txt
    req_file = temp_repo / "requirements.txt"
    req_file.write_text("pytest==8.0.0", encoding="utf-8")
    hash_1 = verifier._calculate_lockfile_hash(temp_repo)
    assert hash_1 != "no-lockfiles"
    assert len(hash_1) == 16

    # Modify requirements.txt
    req_file.write_text("pytest==8.1.0", encoding="utf-8")
    hash_2 = verifier._calculate_lockfile_hash(temp_repo)
    assert hash_2 != hash_1

    # Add package.json
    pkg_file = temp_repo / "package.json"
    pkg_file.write_text('{"dependencies": {}}', encoding="utf-8")
    hash_3 = verifier._calculate_lockfile_hash(temp_repo)
    assert hash_3 != hash_2


def test_detect_test_framework(verifier, temp_repo):
    """Should detect the correct framework based on files."""
    assert verifier._detect_test_framework(temp_repo) is None

    # Python test files
    (temp_repo / "test_math.py").write_text("def test_add(): pass", encoding="utf-8")
    assert verifier._detect_test_framework(temp_repo) == "pytest"

    # Clean up
    (temp_repo / "test_math.py").unlink()

    # package.json with jest devDependency
    pkg_file = temp_repo / "package.json"
    pkg_file.write_text('{"devDependencies": {"jest": "^29.0.0"}}', encoding="utf-8")
    assert verifier._detect_test_framework(temp_repo) == "jest"


def test_find_targeted_tests(verifier, temp_repo):
    """Should select tests targeting modified files."""
    # Set up files
    # Calculator code
    src_dir = temp_repo / "src"
    src_dir.mkdir()
    calc_file = src_dir / "calculator.py"
    calc_file.write_text("def add(a, b): return a + b", encoding="utf-8")

    # Unrelated code
    logger_file = src_dir / "logger.py"
    logger_file.write_text("def log(msg): print(msg)", encoding="utf-8")

    # Test directory
    tests_dir = temp_repo / "tests"
    tests_dir.mkdir()
    
    test_calc = tests_dir / "test_calculator.py"
    test_calc.write_text("import src.calculator\ndef test_calc(): pass", encoding="utf-8")

    test_logger = tests_dir / "test_logger.py"
    test_logger.write_text("import src.logger\ndef test_log(): pass", encoding="utf-8")

    test_unrelated = tests_dir / "test_ui.py"
    test_unrelated.write_text("def test_ui(): pass", encoding="utf-8")

    # Create Patch changing calculator.py
    patch = Patch(
        incident_id="00000000-0000-0000-0000-000000000000",
        diff="",
        reasoning="",
        confidence=0.9,
        files_changed=[
            FileChange(path="src/calculator.py", action="modify", additions=1, deletions=1)
        ]
    )

    targeted = verifier._find_targeted_tests(temp_repo, patch, "pytest")
    
    # test_calculator.py matches by naming convention ("calculator" in name)
    assert any("test_calculator.py" in t for t in targeted)
    # test_logger.py and test_ui.py should NOT be in targeted
    assert not any("test_logger.py" in t for t in targeted)
    assert not any("test_ui.py" in t for t in targeted)


@pytest.mark.asyncio
async def test_run_pytest_calls_sandbox_correctly(verifier, temp_repo):
    """Should run pytest in sandbox without pip install and target specific tests."""
    verifier.sandbox.run = AsyncMock(return_value=SandboxResult(
        exit_code=0, stdout="test_calculator.py::test_add PASSED", stderr="", duration_seconds=1.5
    ))

    test_files = ["tests/test_calculator.py"]
    results = await verifier._run_pytest(temp_repo, test_files, timeout=60)

    assert len(results) == 1
    assert results[0].name == "test_calculator.py::test_add"
    
    # Assert sandbox.run was called with correct command
    verifier.sandbox.run.assert_called_once_with(
        str(temp_repo),
        ["python", "-m", "pytest", "-v", "--tb=short", "tests/test_calculator.py"],
        timeout=60
    )


@pytest.mark.asyncio
async def test_prep_dependencies_uses_docker_build(temp_repo):
    """Should run docker build on lockfile change."""
    runner = SandboxRunner()
    
    # Mock subprocess execution
    inspect_mock = AsyncMock()
    inspect_mock.returncode = 1 # Image doesn't exist
    
    build_mock = AsyncMock()
    build_mock.returncode = 0 # Build success
    build_mock.communicate = AsyncMock(return_value=(b"Successfully built", b""))
    
    with patch("asyncio.create_subprocess_exec") as mock_exec:
        # Mock inspect failing (image doesn't exist) then build succeeding
        mock_exec.side_effect = [inspect_mock, build_mock]
        
        req_file = temp_repo / "requirements.txt"
        req_file.write_text("pytest==8.0.0", encoding="utf-8")
        
        success = await runner.prep_dependencies(temp_repo, "pytest", "abc123hash")
        
        assert success is True
        assert runner.config.image == "neverdown-env:abc123hash"
        
        # Verify it attempted to build
        assert mock_exec.call_count == 2
        # First call is inspect
        mock_exec.assert_any_call(
            "docker", "image", "inspect", "neverdown-env:abc123hash",
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL
        )
