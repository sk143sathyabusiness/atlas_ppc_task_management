from __future__ import annotations

from dataclasses import dataclass, asdict
from threading import RLock


@dataclass
class Receipt:
    article_id: str
    trim_group: str
    qty: float
    reference: str
    entered_by: str
    confirmed: bool = False
    confirmed_by: str | None = None

    def key(self) -> tuple[str, str, str]:
        return (self.article_id, self.trim_group.strip().lower(), self.reference.strip().lower())


class ReceiptStore:
    def __init__(self) -> None:
        self._lock = RLock()
        self._items: dict[tuple[str, str, str], Receipt] = {}

    def upsert(self, article_id: str, trim_group: str, qty: float, reference: str, entered_by: str, confirm: bool = False) -> Receipt:
        rec = Receipt(article_id=article_id, trim_group=trim_group, qty=float(qty), reference=reference, entered_by=entered_by)
        if confirm:
            rec.confirmed = True
            rec.confirmed_by = entered_by
        with self._lock:
            existing = self._items.get(rec.key())
            if existing:
                existing.qty = rec.qty
                existing.entered_by = entered_by
                if confirm:
                    existing.confirmed = True
                    existing.confirmed_by = entered_by
                return existing
            self._items[rec.key()] = rec
            return rec

    def confirm(self, article_id: str, trim_group: str, reference: str, user: str) -> Receipt | None:
        key = (article_id, trim_group.strip().lower(), reference.strip().lower())
        with self._lock:
            rec = self._items.get(key)
            if not rec:
                return None
            rec.confirmed = True
            rec.confirmed_by = user
            return rec

    def list(self) -> list[dict]:
        with self._lock:
            return [asdict(v) for v in self._items.values()]

    def for_article(self, article_id: str) -> list[dict]:
        with self._lock:
            return [asdict(v) for v in self._items.values() if v.article_id == article_id]


class ReceiptRegistry:
    def __init__(self) -> None:
        self._lock = RLock()
        self._stores: dict[str, ReceiptStore] = {}

    def for_user(self, user_id: str) -> ReceiptStore:
        with self._lock:
            if user_id not in self._stores:
                self._stores[user_id] = ReceiptStore()
            return self._stores[user_id]
