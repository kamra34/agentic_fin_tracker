"""
The assistant's endpoints: ask a question and watch it being answered, browse earlier
conversations, and (for admins) choose which Claude model each team member runs on.
"""
import asyncio
import json
import logging
from typing import Any, AsyncGenerator, Dict, List, Optional

import anthropic
from anthropic import AsyncAnthropic
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.assistant import store
from app.assistant.briefing import build_briefing
from app.assistant.config import EFFORT_IDS, EFFORTS, MODEL_IDS, MODELS, ROLES, load_settings, save_settings
from app.assistant.engine import AssistantRun, friendly_error
from app.core.config import settings
from app.core.database import ReadOnlySessionLocal, SessionLocal
from app.core.dependencies import get_current_user, get_current_user_readonly, get_db, get_readonly_db
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/chat", tags=["chat"])

NO_KEY = (
    "The assistant is not connected to Claude yet. Add an Anthropic API key to the server as "
    "ANTHROPIC_API_KEY, then try again."
)

_client: Optional[AsyncAnthropic] = None


def get_client() -> Optional[AsyncAnthropic]:
    """One shared client for the process, or None while no API key is configured."""
    global _client
    if not settings.ANTHROPIC_API_KEY:
        return None
    if _client is None:
        _client = AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY, timeout=240.0)
    return _client


# ----------------------------------------------------------------------------- asking

class AskRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: Optional[int] = None


def _sse(event: Dict[str, Any]) -> str:
    return f"data: {json.dumps(event, default=str)}\n\n"


@router.post("/stream")
async def ask(request: AskRequest, current_user: User = Depends(get_current_user_readonly)):
    """
    Answer a question, reporting every step as it happens (Server-Sent Events).

    Events: `start` (which conversation), `step` (a team member started, updated or finished
    something), `step_text` (its reasoning, as it arrives), `text` (the answer, as it arrives),
    `text_reset` (what was written so far was a remark, not the answer), `chart`, `followups`,
    `title`, then `done` or `error`.
    """
    user_id = current_user.id
    question = request.message.strip()
    conversation_id = request.conversation_id

    async def events() -> AsyncGenerator[str, None]:
        queue: asyncio.Queue = asyncio.Queue()
        task = asyncio.create_task(_answer(user_id, question, conversation_id, queue.put_nowait))
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"   # stops proxies closing a quiet connection
                    continue
                if event is None:
                    break
                yield _sse(event)
        finally:
            if not task.done():
                task.cancel()   # the reader went away: stop spending on an answer nobody will see

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


async def _answer(user_id: int, question: str, conversation_id: Optional[int], emit) -> None:
    """Run the whole answer and store it. Database work happens in short sessions on worker threads."""
    run: Optional[AssistantRun] = None
    saved_to: Optional[int] = None
    error: Optional[str] = None
    stopped = False
    try:
        def begin():
            with SessionLocal() as db:
                conversation = store.start_or_continue(db, user_id, conversation_id, question)
                return conversation.id, conversation.title, store.history_for_model(conversation), len(conversation.messages)

        saved_to, title, history, message_count = await asyncio.to_thread(begin)
        emit({"type": "start", "conversation_id": saved_to, "title": title})

        client = get_client()
        if client is None:
            error = NO_KEY
            return

        def prepare():
            with ReadOnlySessionLocal() as db:
                return load_settings(db), build_briefing(db, user_id)

        team, briefing = await asyncio.to_thread(prepare)
        run = AssistantRun(client, team, user_id, briefing, emit)
        answer = await run.run(history)

        extras = await run.title_and_followups(question, answer, want_title=message_count <= 1)
        if extras.get("followups"):
            emit({"type": "followups", "items": extras["followups"]})
        if extras.get("title"):
            emit({"type": "title", "conversation_id": saved_to, "title": extras["title"]})

        def finish():
            with SessionLocal() as db:
                meta = {**run.summary(), "followups": extras.get("followups") or []}
                message_id = store.save_answer(db, saved_to, answer, meta)
                if extras.get("title"):
                    conversation = store.get_conversation(db, user_id, saved_to)
                    if conversation:
                        store.rename(db, conversation, extras["title"])
                return message_id, meta

        message_id, meta = await asyncio.to_thread(finish)
        emit({"type": "done", "message_id": message_id, "meta": {k: v for k, v in meta.items() if k != "findings"}})
    except asyncio.CancelledError:
        stopped = True
        raise
    except Exception as err:
        if not isinstance(err, anthropic.AnthropicError):
            logger.exception("assistant run failed")
        error = friendly_error(err)
    finally:
        if error or stopped:
            if saved_to is not None:
                partial = run.answer if run else ""
                meta = {**(run.summary() if run else {}), **({"error": error} if error else {"stopped": True})}

                def keep():
                    with SessionLocal() as db:
                        store.save_answer(db, saved_to, partial, meta)

                try:
                    await asyncio.shield(asyncio.to_thread(keep))
                except BaseException:
                    pass
            if error:
                emit({"type": "error", "message": error})
        emit(None)


# ---------------------------------------------------------------------- conversations

class RenameRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)


@router.get("/conversations")
async def conversations(current_user: User = Depends(get_current_user_readonly), db: Session = Depends(get_readonly_db)):
    return store.list_conversations(db, current_user.id)


@router.get("/conversations/{conversation_id}")
async def conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user_readonly),
    db: Session = Depends(get_readonly_db),
):
    found = store.get_conversation(db, current_user.id, conversation_id)
    if not found:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    payload = store.conversation_payload(found)
    for message in payload["messages"]:
        message["meta"].pop("findings", None)   # working notes for the model, not for the page
    return payload


@router.patch("/conversations/{conversation_id}")
async def rename_conversation(
    conversation_id: int,
    request: RenameRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    found = store.get_conversation(db, current_user.id, conversation_id)
    if not found:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    store.rename(db, found, request.title)
    return {"id": found.id, "title": found.title}


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    found = store.get_conversation(db, current_user.id, conversation_id)
    if not found:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    db.delete(found)
    db.commit()
    return {"deleted": conversation_id}


# -------------------------------------------------------------------------- settings

class RoleChoiceIn(BaseModel):
    model: str
    effort: str


class SettingsIn(BaseModel):
    roles: Dict[str, RoleChoiceIn]
    web_search: bool = True


def _settings_payload(db: Session, user: User) -> Dict[str, Any]:
    team = load_settings(db)
    return {
        "connected": bool(settings.ANTHROPIC_API_KEY),
        "can_edit": bool(user.is_superuser),
        "web_search": team.web_search,
        "roles": [
            {
                "key": role.key,
                "name": role.name,
                "job": role.job,
                "model": team.of(role.key).model,
                "effort": team.of(role.key).effort,
                "default_model": role.model,
                "default_effort": role.effort,
            }
            for role in ROLES
        ],
        "models": MODELS,
        "efforts": EFFORTS,
    }


@router.get("/settings")
async def read_settings(current_user: User = Depends(get_current_user_readonly), db: Session = Depends(get_readonly_db)):
    """The assistant's team and the model each member runs on. Anyone signed in may read it."""
    return _settings_payload(db, current_user)


@router.put("/settings")
async def write_settings(request: SettingsIn, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Change which model and effort each team member uses. Admins only, and it applies to everyone."""
    if not current_user.is_superuser:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only an admin can change the assistant's models")
    roles: Dict[str, Dict[str, str]] = {}
    for role in ROLES:
        choice = request.roles.get(role.key)
        if choice is None:
            continue
        if choice.model not in MODEL_IDS:
            raise HTTPException(status_code=422, detail=f"Unknown model for {role.name}: {choice.model}")
        if choice.effort not in EFFORT_IDS:
            raise HTTPException(status_code=422, detail=f"Unknown effort for {role.name}: {choice.effort}")
        roles[role.key] = {"model": choice.model, "effort": choice.effort}
    save_settings(db, roles, request.web_search)
    return _settings_payload(db, current_user)


@router.post("/settings/test")
async def test_connection(current_user: User = Depends(get_current_user_readonly), db: Session = Depends(get_readonly_db)):
    """Send each chosen model one tiny request, to prove the API key works with it. Admins only."""
    if not current_user.is_superuser:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only an admin can test the connection")
    client = get_client()
    if client is None:
        return {"ok": False, "message": NO_KEY, "models": []}
    team = load_settings(db)
    chosen: List[str] = sorted({team.of(role.key).model for role in ROLES})

    async def probe(model: str) -> Dict[str, Any]:
        try:
            await client.messages.create(
                model=model,
                max_tokens=64,
                output_config={"effort": "low"},
                messages=[{"role": "user", "content": "Reply with the single word: ready"}],
            )
            return {"model": model, "ok": True, "message": "Working"}
        except Exception as err:
            return {"model": model, "ok": False, "message": friendly_error(err)}

    results = await asyncio.gather(*(probe(m) for m in chosen))
    ok = all(r["ok"] for r in results)
    return {"ok": ok, "message": "Claude answered on every chosen model." if ok else "At least one model did not answer.", "models": results}
