from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, require_teacher
from app.database import get_db
from app.models import MediaAsset, MediaFolder, User
from app.schemas import MediaAssetOut, MediaFolderCreate, MediaFolderOut
from app.storage import get_storage_backend

router = APIRouter(prefix="/api/media", tags=["Aurax Media Library"])

ALLOWED_MEDIA_EXTENSIONS = {".png", ".jpg", ".jpeg", ".pdf", ".webp"}


@router.get("/folders", response_model=List[MediaFolderOut])
def list_folders(
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    folders = (
        db.query(MediaFolder)
        .options(joinedload(MediaFolder.assets))
        .order_by(MediaFolder.created_at.desc())
        .all()
    )
    return [MediaFolderOut.model_validate(f) for f in folders]


@router.post("/folders", response_model=MediaFolderOut, status_code=status.HTTP_201_CREATED)
def create_folder(
    payload: MediaFolderCreate,
    db: Session = Depends(get_db),
    staff: User = Depends(require_teacher),
):
    folder = MediaFolder(name=payload.name.strip(), created_by=staff.id)
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return MediaFolderOut(id=folder.id, name=folder.name, created_at=folder.created_at, assets=[])


@router.get("/assets", response_model=List[MediaAssetOut])
def list_assets(
    folder_id: Optional[int] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    query = db.query(MediaAsset)
    if folder_id is not None:
        query = query.filter(MediaAsset.folder_id == folder_id)
    assets = query.order_by(MediaAsset.created_at.desc()).all()
    return [MediaAssetOut.model_validate(a) for a in assets]


@router.post("/upload", response_model=MediaAssetOut, status_code=status.HTTP_201_CREATED)
async def upload_media_asset(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    folder_id: Optional[int] = Form(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Upload a photo, screenshot, or PDF (used by Teachers in Aurax library and Students in submissions)."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required")

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_MEDIA_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Allowed: PNG, JPG, JPEG, WEBP, PDF.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    storage = get_storage_backend()
    stored_path = storage.save_file(content, file.filename)

    asset = MediaAsset(
        folder_id=folder_id,
        title=(title or "").strip() or Path(file.filename).stem,
        file_path=stored_path,
        original_filename=file.filename,
        mime_type=file.content_type,
        uploaded_by=user.id,
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return MediaAssetOut.model_validate(asset)


@router.get("/files/{stored_path}")
def serve_media_file(stored_path: str):
    """Serve an uploaded image or PDF from storage."""
    if "/" in stored_path or "\\" in stored_path or ".." in stored_path:
        raise HTTPException(status_code=400, detail="Invalid file path")
    storage = get_storage_backend()
    path = storage.get_file_path(stored_path)
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path)
