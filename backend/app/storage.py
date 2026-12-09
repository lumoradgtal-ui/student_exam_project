from pathlib import Path
from typing import Protocol
import uuid


class StorageBackend(Protocol):
    def save_file(self, content: bytes, original_filename: str) -> str: ...
    def get_file_path(self, stored_path: str) -> Path: ...
    def delete_file(self, stored_path: str) -> None: ...


class LocalStorageBackend:
    """Local filesystem storage backend, designed to be swappable for cloud storage."""

    def __init__(self, base_dir: str):
        self.base_dir = Path(base_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def save_file(self, content: bytes, original_filename: str) -> str:
        ext = Path(original_filename).suffix.lower()
        unique_name = f"{uuid.uuid4().hex}{ext}"
        target_path = self.base_dir / unique_name
        target_path.write_bytes(content)
        return unique_name

    def get_file_path(self, stored_path: str) -> Path:
        return self.base_dir / stored_path

    def delete_file(self, stored_path: str) -> None:
        target = self.get_file_path(stored_path)
        if target.exists() and target.is_file():
            target.unlink()


def get_storage_backend() -> StorageBackend:
    from app.config import get_settings

    settings = get_settings()
    if settings.STORAGE_BACKEND == "local":
        return LocalStorageBackend(settings.LOCAL_STORAGE_DIR)
    raise ValueError(f"Unsupported storage backend: {settings.STORAGE_BACKEND}")
