from fastapi import APIRouter

from app.services.agent import AgentSummary, build_summary
from app.api.deps import UserStore

router = APIRouter()


@router.get("/api/agent/summary")
def agent_summary(store: UserStore) -> AgentSummary:
    return build_summary(store)
