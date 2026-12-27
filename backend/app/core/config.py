import os
from dataclasses import dataclass


@dataclass
class Settings:
    frontend_origin: str = "http://localhost:5173"
    max_upload_bytes: int = 25 * 1024 * 1024
    supabase_url: str | None = None
    supabase_key: str | None = None
    google_api_key: str | None = None
    ms_client_id: str | None = None
    ms_client_secret: str | None = None
    ms_tenant_id: str | None = None
    poll_interval_seconds: int = 300
    atlas_service_key: str = ""


def get_settings() -> Settings:
    defaults = Settings()
    return Settings(
        atlas_service_key=os.environ.get("ATLAS_SERVICE_KEY", ""),
        frontend_origin=os.environ.get("FRONTEND_ORIGIN", defaults.frontend_origin),
        max_upload_bytes=int(os.environ.get("MAX_UPLOAD_BYTES", defaults.max_upload_bytes)),
        supabase_url=os.environ.get("SUPABASE_URL"),
        supabase_key=os.environ.get("SUPABASE_KEY"),
        google_api_key=os.environ.get("GOOGLE_API_KEY"),
        ms_client_id=os.environ.get("MS_CLIENT_ID"),
        ms_client_secret=os.environ.get("MS_CLIENT_SECRET"),
        ms_tenant_id=os.environ.get("MS_TENANT_ID"),
        poll_interval_seconds=int(os.environ.get("POLL_INTERVAL_SECONDS", defaults.poll_interval_seconds)),
    )
