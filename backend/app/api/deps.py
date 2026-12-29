from secrets import compare_digest
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException, Request

from app.services.engine_service import TrimsEngineService
from app.services.store import SourceStore


async def _supabase_user(request: Request, token: str) -> str:
    """Resolve a Supabase access token to its user id through Auth."""
    settings = request.app.state.settings
    base = (settings.supabase_url or "").rstrip("/")
    key = settings.supabase_key or ""
    if not base or not key:
        raise HTTPException(401, "supabase auth is not configured")
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(
                f"{base}/auth/v1/user",
                headers={"apikey": key, "Authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(503, "could not verify session") from exc
    if response.status_code != 200:
        raise HTTPException(401, "invalid session")
    try:
        payload = response.json()
    except ValueError as exc:
        raise HTTPException(401, "invalid session") from exc
    user_id = str(payload.get("id") or "").strip() if isinstance(payload, dict) else ""
    if not user_id or "," in user_id:
        raise HTTPException(401, "invalid session")
    return user_id


def _static_user(request: Request) -> str:
    """Server-to-server key for tests/internal jobs; never shipped to browsers."""
    expected = request.app.state.settings.atlas_service_key
    keys = request.headers.getlist("X-Atlas-Key")
    if not expected.strip() or len(keys) != 1 or not compare_digest(keys[0].encode(), expected.encode()):
        raise HTTPException(401, "invalid atlas key")
    users = request.headers.getlist("X-Atlas-User")
    if len(users) != 1 or not users[0].strip() or ',' in users[0]:
        raise HTTPException(400, "X-Atlas-User required")
    return users[0].strip()


async def current_user(request: Request) -> str:
    auth = request.headers.getlist("Authorization")
    if auth:
        if len(auth) != 1:
            raise HTTPException(401, "invalid authorization header")
        scheme, _, token = auth[0].partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            raise HTTPException(401, "invalid authorization header")
        return await _supabase_user(request, token.strip())
    return _static_user(request)


def current_store(request: Request, user: str = Depends(current_user)) -> SourceStore:
    return SourceStore.for_user(user, request.app.state.sessions)


def current_engine(request: Request, user: str = Depends(current_user)) -> TrimsEngineService:
    return TrimsEngineService.for_user(user, request.app.state.sessions)


CurrentUser = Annotated[str, Depends(current_user)]
UserStore = Annotated[SourceStore, Depends(current_store)]
UserEngine = Annotated[TrimsEngineService, Depends(current_engine)]
