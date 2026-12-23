"""Tags API: the owner's tags (suggestions ordered by use)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.dependencies import current_user
from app.db import get_db
from app.models import User
from app.schemas import TagWithCount
from app.tags import service
from app.tags.service import display_tag_name

router = APIRouter(prefix="/api/tags", dependencies=[Depends(current_user)], tags=["tags"])


@router.get("", response_model=list[TagWithCount])
def list_tags(
    user: User = Depends(current_user), db: Session = Depends(get_db)
) -> list[TagWithCount]:
    return [
        TagWithCount(id=tag.id, name=display_tag_name(tag.name), kind=tag.kind, usage_count=usage)  # type: ignore[arg-type]
        for tag, usage in service.list_tags(db, user)
    ]
