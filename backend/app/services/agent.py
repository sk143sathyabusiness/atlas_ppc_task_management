from pydantic import BaseModel

from app.services.store import ALL_ROLES, Role, SourceStore


class AgentSummary(BaseModel):
    documents_present: list[Role]
    missing: list[Role]
    highlights: list[str]
    totals: dict[str, int]


def build_summary(store: SourceStore) -> AgentSummary:
    documents_present: list[Role] = []
    missing: list[Role] = []
    highlights: list[str] = []
    for role in ALL_ROLES:
        snapshot = store.get(role)
        if snapshot is None or snapshot.data is None:
            missing.append(role)
            continue
        documents_present.append(role)
        highlights.append(f"{role}: {len(snapshot.data)} bytes")
    return AgentSummary(
        documents_present=documents_present,
        missing=missing,
        highlights=highlights,
        totals={"files": len(documents_present)},
    )
