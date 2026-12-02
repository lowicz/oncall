from fastapi import APIRouter

from oncall.accent import accents_on
from oncall.config import get_settings
from oncall.domain.clock import business_today
from oncall.notifications.service import UNDO_WINDOW
from oncall.presentation.system import HealthResponse, PublicConfigResponse

router = APIRouter()


@router.get("/api/v1/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse()


@router.get("/api/v1/config", response_model=PublicConfigResponse)
async def public_config() -> PublicConfigResponse:
    settings = get_settings()
    return PublicConfigResponse(
        ldap_enabled=settings.ldap_enabled,
        sso_enabled=settings.sso_enabled,
        app_name=settings.app_name,
        app_subtitle=settings.app_subtitle,
        accent=accents_on(business_today(), settings.accent, settings.accent_season),
        version=settings.version,
        audit_retention_days=settings.retention_audit_days,
        login_audit_retention_days=settings.retention_login_audit_days,
        undo_window_seconds=int(UNDO_WINDOW.total_seconds()),
    )
