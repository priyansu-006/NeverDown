"""Tests for the Codebase RAG Index service."""

import os
import shutil
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch
import pytest

from services.codebase_index import CodebaseIndexService
from config.settings import Settings


@pytest.fixture
def temp_chroma_dir():
    """Create a temporary directory for Chroma DB."""
    temp_dir = tempfile.mkdtemp()
    yield Path(temp_dir)
    shutil.rmtree(temp_dir, ignore_errors=True)


@pytest.fixture
def index_service(temp_chroma_dir):
    """Create a codebase index service using the temp directory."""
    custom_settings = Settings(
        CHROMA_DB_DIR=str(temp_chroma_dir),
        EMBEDDING_PROVIDER="local",
        EMBEDDING_MODEL="all-MiniLM-L6-v2"
    )
    with patch("services.codebase_index.get_settings", return_value=custom_settings):
        # Import chromadb inside the patch to ensure it reads the custom settings
        import chromadb
        service = CodebaseIndexService()
        yield service
        # Clean up collections
        try:
            service.client.delete_collection("codebase_chunks")
        except Exception:
            pass


def test_sanitize_content_in_indexer(index_service):
    """Index service should redact secrets before returning chunk content."""
    secret_code = "AWS_KEY = 'AKIAIOSFODNN7EXAMPLE'\ndef foo():\n    return 42"
    sanitized = index_service._sanitize_content(secret_code, "test_file.py")
    
    assert "AKIAIOSFODNN7EXAMPLE" not in sanitized
    assert "<REDACTED_AWS_ACCESS_KEY>" in sanitized
    assert "def foo():" in sanitized


def test_chunk_file_python_boundaries(index_service, temp_chroma_dir):
    """Python files should be chunked correctly along function/class boundaries."""
    temp_file = Path(temp_chroma_dir) / "sample.py"
    
    # Generate a python file with distinct sections
    lines = []
    lines.append("class Calculator:")
    lines.extend([f"    def add_{i}(self, x, y): return x + {i}" for i in range(100)]) # ~100 lines
    lines.append("class Logger:")
    lines.extend([f"    def log_{i}(self, msg): print(msg)" for i in range(100)]) # ~100 lines
    
    temp_file.write_text("\n".join(lines), encoding="utf-8")
    
    chunks = index_service._chunk_file(temp_file, "sample.py")
    
    # Should have split at the Calculator/Logger boundary or via sliding window
    assert len(chunks) >= 2
    # Verify line ranges are set
    assert chunks[0]["start_line"] == 1
    assert chunks[-1]["end_line"] == len(lines)


def test_sliding_window_chunks(index_service):
    """Should segment lines using sliding windows with overlap."""
    lines = [f"line {i}" for i in range(500)]
    chunks = index_service._sliding_window_chunks(lines, 1)
    
    # 500 lines with chunk_size = 250, overlap = 50:
    # Chunk 1: 0 to 250
    # Chunk 2: 200 to 450
    # Chunk 3: 400 to 500
    assert len(chunks) == 3
    assert chunks[0]["start_line"] == 1
    assert chunks[0]["end_line"] == 250
    assert chunks[1]["start_line"] == 201
    assert chunks[1]["end_line"] == 450
    assert chunks[2]["start_line"] == 401
    assert chunks[2]["end_line"] == 500


@pytest.mark.asyncio
async def test_full_and_incremental_indexing(index_service, temp_chroma_dir):
    """Should perform full index and then incremental update based on git diff."""
    repo_dir = Path(temp_chroma_dir) / "repo"
    repo_dir.mkdir()
    
    # Set up repo files
    file_a = repo_dir / "file_a.py"
    file_a.write_text("def hello():\n    return 'world'", encoding="utf-8")
    
    file_b = repo_dir / "file_b.py"
    file_b.write_text("def foo():\n    return 'bar'", encoding="utf-8")
    
    repo_url = "https://github.com/test-org/rag-repo"
    
    # Mock git diff and validation for incremental index
    with patch.object(index_service, "_get_git_changed_files") as mock_diff:
        # 1. First index (Full index)
        index_service.index_repository(str(repo_dir), repo_url, "commit_one")
        
        # Verify both files are in Chroma collection
        results = index_service.retrieve("hello", k=5, filters={"repo_url": repo_url})
        assert len(results) >= 1
        assert any(r["file_path"] == "file_a.py" for r in results)
        
        # 2. Modify file_a, delete file_b, and perform incremental update
        file_a.write_text("def hello_universe():\n    return 'space'", encoding="utf-8")
        file_b.unlink()
        
        # Mock git diff returning file_a.py and file_b.py changed
        mock_diff.return_value = ["file_a.py", "file_b.py"]
        
        index_service.index_repository(str(repo_dir), repo_url, "commit_two")
        
        # 3. Retrieve and verify
        # File A should be updated
        res_a = index_service.retrieve("hello_universe", k=5, filters={"repo_url": repo_url})
        assert len(res_a) >= 1
        assert res_a[0]["file_path"] == "file_a.py"
        assert "hello_universe" in res_a[0]["text"]
        
        # File B should be gone
        res_b = index_service.retrieve("foo", k=5, filters={"repo_url": repo_url})
        assert not any(r["file_path"] == "file_b.py" for r in res_b)
