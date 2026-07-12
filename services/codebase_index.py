"""Codebase Index Service - Persistent RAG for NeverDown."""

import hashlib
import json
import os
import re
import shutil
from pathlib import Path
from typing import Any, Dict, List, Optional

from config.logging_config import get_logger
from config.settings import get_settings
from agents.agent_0_sanitizer.patterns import PatternMatcher
from agents.agent_0_sanitizer.redactor import Redactor

logger = get_logger(__name__)


class CodebaseIndexService:
    """Manages chunking, vectorizing, and retrieving code snippets from Chroma DB."""

    def __init__(self):
        self.settings = get_settings()
        self.chroma_dir = self.settings.CHROMA_DB_DIR
        os.makedirs(self.chroma_dir, exist_ok=True)

        # Import chromadb dynamically to allow pip installation to finish
        import chromadb
        self.client = chromadb.PersistentClient(path=self.chroma_dir)
        self.emb_fn = self._get_embedding_function()
        self.collection = self.client.get_or_create_collection(
            name="codebase_chunks",
            embedding_function=self.emb_fn
        )
        self.pattern_matcher = PatternMatcher()
        self.redactor = Redactor()

    def _get_embedding_function(self):
        """Get embedding function based on configuration settings."""
        from chromadb.utils import embedding_functions
        provider = self.settings.EMBEDDING_PROVIDER.lower()
        model = self.settings.EMBEDDING_MODEL

        if provider == "openai":
            api_key = self.settings.LLM_API_KEY.get_secret_value() if self.settings.LLM_API_KEY else ""
            return embedding_functions.OpenAIEmbeddingFunction(
                api_key=api_key,
                model_name=model
            )
        else:
            # Default to local SentenceTransformers (Chroma's default)
            return embedding_functions.DefaultEmbeddingFunction()

    def _get_repo_hash(self, repo_url: str) -> str:
        """Generate a unique directory-safe hash for a repository URL."""
        return hashlib.md5(repo_url.encode("utf-8")).hexdigest()[:12]

    def _get_metadata_path(self, repo_url: str) -> Path:
        """Get path to the metadata file for a repo."""
        repo_hash = self._get_repo_hash(repo_url)
        return Path(self.chroma_dir) / repo_hash / "metadata.json"

    def _get_last_indexed_commit(self, repo_url: str) -> Optional[str]:
        """Retrieve the last indexed commit SHA for a repository."""
        meta_path = self._get_metadata_path(repo_url)
        if meta_path.exists():
            try:
                data = json.loads(meta_path.read_text(encoding="utf-8"))
                return data.get("last_indexed_commit")
            except Exception as e:
                logger.warning("Failed to read index metadata", repo_url=repo_url, error=str(e))
        return None

    def _save_metadata(self, repo_url: str, commit_sha: str) -> None:
        """Save index metadata for a repository."""
        meta_path = self._get_metadata_path(repo_url)
        meta_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            meta_path.write_text(
                json.dumps({"last_indexed_commit": commit_sha, "indexed_at": os.environ.get("CURRENT_TIME", "")}),
                encoding="utf-8"
            )
        except Exception as e:
            logger.error("Failed to save index metadata", repo_url=repo_url, error=str(e))

    def _sanitize_content(self, content: str, file_path: str) -> str:
        """Redact secrets from code content before indexing."""
        matches = self.pattern_matcher.find_secrets(content, file_path)
        entropy_matches = self.pattern_matcher.find_high_entropy_strings(content)
        existing_ranges = {(m.start, m.end) for m in matches}
        
        for em in entropy_matches:
            if not any(self._ranges_overlap((em.start, em.end), r) for r in existing_ranges):
                matches.append(em)
                
        if matches:
            return self.redactor.redact(content, matches).redacted_content
        return content

    def _ranges_overlap(self, r1: tuple, r2: tuple) -> bool:
        """Check if two ranges (start, end) overlap."""
        return r1[0] < r2[1] and r2[0] < r1[1]

    def _build_where(self, filters: dict) -> dict:
        """Convert a plain filter dict to Chroma-compatible where clause.
        
        Chroma requires $and for multiple conditions.
        """
        if not filters:
            return {}
        items = list(filters.items())
        if len(items) == 1:
            return {items[0][0]: {"$eq": items[0][1]}}
        return {
            "$and": [{k: {"$eq": v}} for k, v in items]
        }

    def _should_index_file(self, file_path: Path, rel_path: str) -> bool:
        """Determine if a file should be chunked and indexed."""
        # Standard ignored patterns
        ignored_dirs = {
            'node_modules', 'dist', '.next', 'build', 
            'venv', '.venv', '__pycache__', 'out', '.vercel', '.git'
        }
        for part in Path(rel_path).parts[:-1]:
            if part.startswith('.') or part in ignored_dirs:
                return False
                
        # Index standard code & text formats
        allowed_extensions = {
            '.py', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
            '.json', '.yaml', '.yml', '.html', '.css', '.toml',
            '.md', '.sh', '.sql', '.ini', '.config'
        }
        if file_path.suffix.lower() in allowed_extensions:
            return True
        if file_path.name in ("Dockerfile", "Makefile", "Jenkinsfile"):
            return True
        return False

    def _chunk_file(self, file_path: Path, rel_path: str) -> List[Dict[str, Any]]:
        """Chunk a code file into smaller blocks."""
        chunks = []
        try:
            raw_content = file_path.read_text(encoding="utf-8", errors="replace")
        except Exception as e:
            logger.warning("Failed to read file for chunking", file=str(rel_path), error=str(e))
            return chunks

        # Sanitize before chunking to protect secrets
        content = self._sanitize_content(raw_content, rel_path)
        lines = content.splitlines()
        total_lines = len(lines)

        if total_lines == 0:
            return chunks

        # If file is small, make it a single chunk
        if total_lines <= 150:
            chunks.append({
                "text": content,
                "start_line": 1,
                "end_line": total_lines
            })
            return chunks

        # Target chunking by Python definitions or sliding window
        if file_path.suffix == ".py":
            # Simple boundary detection by definition
            chunk_boundaries = [0]
            for idx, line in enumerate(lines):
                # Detect start of class or function or decorator
                if line.startswith(("def ", "class ", "@")):
                    if idx - chunk_boundaries[-1] >= 50: # Avoid tiny chunks
                        chunk_boundaries.append(idx)
            chunk_boundaries.append(total_lines)

            # Build chunks based on boundaries
            for i in range(len(chunk_boundaries) - 1):
                start = chunk_boundaries[i]
                end = chunk_boundaries[i+1]
                # If a chunk is too large, split it with sliding window
                if end - start > 300:
                    chunks.extend(self._sliding_window_chunks(lines[start:end], start + 1))
                else:
                    chunk_text = "\n".join(lines[start:end])
                    chunks.append({
                        "text": chunk_text,
                        "start_line": start + 1,
                        "end_line": end
                    })
        else:
            # Non-python: use standard sliding window
            chunks.extend(self._sliding_window_chunks(lines, 1))

        return chunks

    def _sliding_window_chunks(self, lines: List[str], line_offset: int) -> List[Dict[str, Any]]:
        """Slice lines using a sliding window of ~200-400 lines with overlap."""
        chunks = []
        chunk_size = 250
        overlap = 50
        total = len(lines)
        
        start = 0
        while start < total:
            end = min(start + chunk_size, total)
            chunk_lines = lines[start:end]
            chunk_text = "\n".join(chunk_lines)
            chunks.append({
                "text": chunk_text,
                "start_line": start + line_offset,
                "end_line": end + line_offset - 1
            })
            if end == total:
                break
            start += chunk_size - overlap
            
        return chunks

    def index_repository(self, repo_path: str, repo_url: str, commit_sha: str) -> None:
        """Index a repository, utilizing incremental indexing if a previous commit exists.
        
        Args:
            repo_path: Path to local cloned repo
            repo_url: Repository URL
            commit_sha: Current commit SHA
        """
        repo_dir = Path(repo_path)
        last_commit = self._get_last_indexed_commit(repo_url)

        if last_commit == commit_sha:
            logger.info("Codebase RAG index is already up-to-date", repo_url=repo_url, commit=commit_sha)
            return

        # Perform incremental update if previous commit exists
        if last_commit:
            logger.info("Performing incremental RAG index update", repo_url=repo_url, from_commit=last_commit, to_commit=commit_sha)
            changed_files = self._get_git_changed_files(repo_path, last_commit, commit_sha)
            if changed_files is not None:
                self._update_files_in_index(repo_dir, repo_url, commit_sha, changed_files)
                self._save_metadata(repo_url, commit_sha)
                return
            logger.warning("Git diff failed, falling back to full index rebuild", repo_url=repo_url)

        # Fallback to full rebuild
        logger.info("Rebuilding codebase RAG index from scratch", repo_url=repo_url, commit=commit_sha)
        self.clear_index(repo_url)
        self._index_all_files(repo_dir, repo_url, commit_sha)
        self._save_metadata(repo_url, commit_sha)

    def _get_git_changed_files(self, repo_path: str, old_commit: str, new_commit: str) -> Optional[List[str]]:
        """Get list of changed/added/deleted files using git diff."""
        import subprocess
        try:
            # Validate commits first to avoid git errors
            proc_val = subprocess.run(
                ["git", "cat-file", "-t", old_commit],
                cwd=repo_path,
                capture_output=True,
                text=True
            )
            if proc_val.returncode != 0:
                return None # Old commit doesn't exist locally

            proc = subprocess.run(
                ["git", "diff", "--name-only", old_commit, new_commit],
                cwd=repo_path,
                capture_output=True,
                text=True,
                check=True
            )
            return [line.strip() for line in proc.stdout.splitlines() if line.strip()]
        except Exception as e:
            logger.warning("Failed to calculate git diff for indexing", error=str(e))
            return None

    def _index_all_files(self, repo_dir: Path, repo_url: str, commit_sha: str) -> None:
        """Scan and index all files in the repository."""
        ids = []
        documents = []
        metadatas = []

        for root, _, files in os.walk(repo_dir):
            for file in files:
                file_path = Path(root) / file
                rel_path = str(file_path.relative_to(repo_dir).as_posix())
                
                if self._should_index_file(file_path, rel_path):
                    chunks = self._chunk_file(file_path, rel_path)
                    for idx, chunk in enumerate(chunks):
                        chunk_id = f"{self._get_repo_hash(repo_url)}_{rel_path.replace('/', '_')}_{idx}"
                        ids.append(chunk_id)
                        documents.append(chunk["text"])
                        metadatas.append({
                            "repo_url": repo_url,
                            "commit_sha": commit_sha,
                            "file_path": rel_path,
                            "start_line": chunk["start_line"],
                            "end_line": chunk["end_line"]
                        })

        # Add to Chroma in batches
        if ids:
            batch_size = 100
            for i in range(0, len(ids), batch_size):
                self.collection.add(
                    ids=ids[i:i+batch_size],
                    documents=documents[i:i+batch_size],
                    metadatas=metadatas[i:i+batch_size]
                )
            logger.info("Indexed files successfully", repo_url=repo_url, total_chunks=len(ids))

    def _update_files_in_index(self, repo_dir: Path, repo_url: str, commit_sha: str, changed_files: List[str]) -> None:
        """Update specific files in the index (incremental update)."""
        deleted_count = 0
        added_chunks = 0
        
        for rel_path in changed_files:
            file_path = repo_dir / rel_path
            
            # 1. Clean up old chunks for this file
            # Query IDs first to delete safely
            res = self.collection.get(
                where=self._build_where({"repo_url": repo_url, "file_path": rel_path})
            )
            if res and res.get("ids"):
                self.collection.delete(ids=res["ids"])
                deleted_count += len(res["ids"])

            # 2. Re-chunk and index if file still exists
            if file_path.exists() and self._should_index_file(file_path, rel_path):
                chunks = self._chunk_file(file_path, rel_path)
                if chunks:
                    ids = [f"{self._get_repo_hash(repo_url)}_{rel_path.replace('/', '_')}_{idx}" for idx in range(len(chunks))]
                    documents = [c["text"] for c in chunks]
                    metadatas = [{
                        "repo_url": repo_url,
                        "commit_sha": commit_sha,
                        "file_path": rel_path,
                        "start_line": c["start_line"],
                        "end_line": c["end_line"]
                    } for c in chunks]
                    
                    self.collection.add(
                        ids=ids,
                        documents=documents,
                        metadatas=metadatas
                    )
                    added_chunks += len(ids)

        logger.info(
            "Incremental update complete",
            repo_url=repo_url,
            deleted_old_chunks=deleted_count,
            added_new_chunks=added_chunks
        )

    def retrieve(self, query: str, k: int = 5, filters: Optional[dict] = None) -> List[Dict[str, Any]]:
        """Retrieve the top-k most relevant chunks matching the query.
        
        Args:
            query: The text query (e.g. error message, stack trace)
            k: Number of chunks to retrieve
            filters: Metadata filters (e.g. {"repo_url": "..."})
            
        Returns:
            List of dicts containing document text, file path, and line numbers.
        """
        # Set up filters
        where = self._build_where(filters) if filters else None
        
        try:
            query_kwargs = {
                "query_texts": [query],
                "n_results": k,
            }
            if where:
                query_kwargs["where"] = where
            results = self.collection.query(**query_kwargs)
        except Exception as e:
            logger.error("Chroma retrieval query failed", error=str(e))
            return []

        retrieved = []
        if results and results.get("documents"):
            documents = results["documents"][0]
            metadatas = results["metadatas"][0]
            distances = results.get("distances", [[]])[0]
            
            for idx, doc in enumerate(documents):
                meta = metadatas[idx]
                dist = distances[idx] if idx < len(distances) else 0.0
                retrieved.append({
                    "text": doc,
                    "file_path": meta.get("file_path"),
                    "start_line": meta.get("start_line"),
                    "end_line": meta.get("end_line"),
                    "commit_sha": meta.get("commit_sha"),
                    "distance": dist
                })
        return retrieved

    def clear_index(self, repo_url: str) -> None:
        """Clear all chunks associated with a repository URL."""
        res = self.collection.get(where=self._build_where({"repo_url": repo_url}))
        if res and res.get("ids"):
            self.collection.delete(ids=res["ids"])
            logger.info("Cleared RAG index for repo", repo_url=repo_url, cleared_chunks=len(res["ids"]))
        
        # Clean up metadata file
        meta_path = self._get_metadata_path(repo_url)
        if meta_path.exists():
            try:
                meta_path.unlink()
            except Exception:
                pass


if __name__ == "__main__":
    # Standard CLI usage for pre-indexing a repo
    import sys
    if len(sys.argv) < 4:
        print("Usage: python codebase_index.py <repo_path> <repo_url> <commit_sha>")
        sys.exit(1)
        
    path = sys.argv[1]
    url = sys.argv[2]
    commit = sys.argv[3]
    
    print(f"Indexing repository {url} at commit {commit}...")
    service = CodebaseIndexService()
    service.index_repository(path, url, commit)
    print("Pre-indexing complete.")
