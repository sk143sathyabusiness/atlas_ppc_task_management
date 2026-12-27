from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app.api.deps import current_user

router = APIRouter()


class ReceiptIn(BaseModel):
    article_id: str
    trim_group: str
    qty: float
    reference: str = ''
    confirm: bool = False


class ConfirmIn(BaseModel):
    article_id: str
    trim_group: str
    reference: str = ''


def _store(request: Request, user: str):
    reg = getattr(request.app.state, 'receipt_registry', None)
    if reg is None:
        from app.services.receipts import ReceiptRegistry
        reg = ReceiptRegistry()
        request.app.state.receipt_registry = reg
    return reg.for_user(user)


@router.get('/api/trims/receipts')
async def list_receipts(request: Request):
    user = await current_user(request)
    return {'receipts': _store(request, user).list()}


@router.post('/api/trims/receipt')
async def add_receipt(body: ReceiptIn, request: Request):
    user = await current_user(request)
    if not body.article_id.strip() or not body.trim_group.strip():
        raise HTTPException(status_code=422, detail='article_id and trim_group required')
    rec = _store(request, user).upsert(body.article_id, body.trim_group, body.qty, body.reference, user, body.confirm)
    return {'receipt': rec.__dict__}


@router.post('/api/trims/receipt/confirm')
async def confirm_receipt(body: ConfirmIn, request: Request):
    user = await current_user(request)
    rec = _store(request, user).confirm(body.article_id, body.trim_group, body.reference, user)
    if rec is None:
        raise HTTPException(status_code=404, detail='receipt not found')
    return {'receipt': rec.__dict__}
