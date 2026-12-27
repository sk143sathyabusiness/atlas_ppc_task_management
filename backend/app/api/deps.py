from secrets import compare_digest
from typing import Annotated

from fastapi import Depends, HTTPException, Request

from app.services.engine_service import TrimsEngineService
from app.services.store import SourceStore


async def current_user(request: Request) -> str:
    expected = request.app.state.settings.atlas_service_key
    keys = request.headers.getlist("X-Atlas-Key")
    if not expected.strip() or len(keys) != 1 or not compare_digest(keys[0].encode(), expected.encode()):
        raise HTTPException(401, "invalid atlas key")
    users = request.headers.getlist("X-Atlas-User")
    if len(users) != 1 or not users[0].strip() or ',' in users[0]:
        raise HTTPException(400, "X-Atlas-User required")
    return users[0].strip()


def current_store(request: Request, user: str = Depends(current_user)) -> SourceStore:
    return SourceStore.for_user(user, request.app.state.sessions)


def current_engine(request: Request, user: str = Depends(current_user)) -> TrimsEngineService:
    return TrimsEngineService.for_user(user, request.app.state.sessions)


UserStore = Annotated[SourceStore, Depends(current_store)]
UserEngine = Annotated[TrimsEngineService, Depends(current_engine)]
