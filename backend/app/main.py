import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.agent import router as agent_router
from app.api.engine import router as engine_router
from app.api.trims_receipts import router as trims_receipts_router
from app.api.tracker import router as tracker_router
from app.api.sources import router as sources_router
from app.api.upload import router as upload_router
from app.core.config import get_settings
from app.services.persistence import build_repository
from app.services.remote import DriveFetcher, OneDriveFetcher
from app.services.store import SourceStore


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(title="Trims Automation API")
    application.state.settings = settings
    application.state.sessions = SourceStore.configure(build_repository(settings))

    @application.middleware("http")
    async def prevent_shared_caching(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "private, no-store"
        return response

    application.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in settings.frontend_origin.split(",") if o.strip()],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.include_router(upload_router)
    application.include_router(sources_router)
    application.include_router(agent_router)
    application.include_router(engine_router)
    application.include_router(trims_receipts_router)
    application.include_router(tracker_router)
    application.state.tracker_states = {}
    application.state.drive_fetcher = DriveFetcher(
        httpx.AsyncClient(), settings.google_api_key, settings.max_upload_bytes
    )
    application.state.onedrive_fetcher = OneDriveFetcher(
        httpx.AsyncClient(),
        settings.ms_client_id,
        settings.ms_client_secret,
        settings.ms_tenant_id,
        settings.max_upload_bytes,
    )

    @application.get("/api/health")
    @application.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
