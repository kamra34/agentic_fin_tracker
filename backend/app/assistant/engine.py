"""
One question, start to finish.

The coordinator (a Claude model) reads the question and the briefing, asks its specialists
for what it needs, and writes the answer. Each specialist is its own Claude model with its
own tools:

  coordinator ── ask_data_analyst ──────▶ data analyst ─── run_sql (the user's own records)
              ├─ ask_market_researcher ─▶ market researcher ─── web search
              └─ show_chart

Everything that happens is reported as an event the moment it happens (a step starting,
the reasoning behind it, a query being written, the answer arriving word by word), so the
page can show who is doing what while the user waits.
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional

import anthropic
from anthropic import AsyncAnthropic

from app.assistant import prompts
from app.assistant.briefing import Briefing
from app.assistant.config import NO_FALLBACK, ROLE_BY_KEY, TeamSettings, estimate_cost
from app.assistant.sql import SqlRejected, run_user_sql

logger = logging.getLogger(__name__)

FALLBACK_BETA = "server-side-fallback-2026-07-01"
MAX_ROUNDS = 8          # tool rounds per team member before it has to wrap up
PREVIEW_ROWS = 8        # rows of a query result shown in the step details
CHART_KINDS = ("bar", "line", "donut")
CHART_UNITS = ("currency", "percent", "number")

Emit = Callable[[Dict[str, Any]], None]


# ----------------------------------------------------------------------------- tools

ASK_ANALYST = {
    "name": "ask_data_analyst",
    "description": (
        "Ask the data analyst for figures from the user's own records: expenses (paid and planned), recorded "
        "income, recurring bills and income, accounts, and savings and investment accounts with their history. "
        "It writes and runs the database queries. Put one self-contained request in plain words, with the period "
        "and the grouping you want, for example 'Paid spending per category for each of the last six months'. "
        "For independent requests, call this several times in the same turn."
    ),
    "eager_input_streaming": True,
    "input_schema": {
        "type": "object",
        "properties": {"question": {"type": "string", "description": "What you need to know, in plain words."}},
        "required": ["question"],
    },
}

ASK_RESEARCHER = {
    "name": "ask_market_researcher",
    "description": (
        "Ask the market researcher to look something up on the web: a current share, fund or crypto price, an "
        "exchange rate, an interest rate, what a bank or product offers, or recent financial news. Use it only for "
        "things that are not in the user's own data."
    ),
    "eager_input_streaming": True,
    "input_schema": {
        "type": "object",
        "properties": {"question": {"type": "string", "description": "What to find out, in plain words."}},
        "required": ["question"],
    },
}

SHOW_CHART = {
    "name": "show_chart",
    "description": (
        "Show the user a chart with your answer. 'bar' compares categories or months, 'line' shows a trend over "
        "time, 'donut' shows how one total splits into parts (one series, positive values). Give every series one "
        "value per label, in the same order. Use figures you were given; never invent them."
    ),
    "eager_input_streaming": True,
    "input_schema": {
        "type": "object",
        "properties": {
            "kind": {"type": "string", "enum": list(CHART_KINDS)},
            "title": {"type": "string", "description": "Says what the chart shows, including the period."},
            "labels": {"type": "array", "items": {"type": "string"}, "description": "The x-axis labels or the parts, in order."},
            "series": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {"name": {"type": "string"}, "values": {"type": "array", "items": {"type": "number"}}},
                    "required": ["name", "values"],
                },
            },
            "unit": {"type": "string", "enum": list(CHART_UNITS), "description": "currency for money in the user's currency."},
        },
        "required": ["kind", "title", "labels", "series"],
    },
}

RUN_SQL = {
    "name": "run_sql",
    "description": (
        "Run one read-only PostgreSQL SELECT over the user's tables and get the rows back. Only the tables "
        "described in your instructions exist, and each already holds only this user's rows."
    ),
    "eager_input_streaming": True,
    "input_schema": {
        "type": "object",
        "properties": {
            "purpose": {"type": "string", "description": "A few words on what this query finds. The user sees this while it runs."},
            "sql": {"type": "string", "description": "One SELECT statement (it may start with WITH)."},
        },
        "required": ["purpose", "sql"],
    },
}

WEB_SEARCH = {"type": "web_search_20260318", "name": "web_search", "max_uses": 6}


class AssistantRun:
    """Answers one question for one user and reports each step through `emit`."""

    def __init__(self, client: AsyncAnthropic, team: TeamSettings, user_id: int, briefing: Briefing, emit: Emit):
        self.client = client
        self.team = team
        self.user_id = user_id
        self.briefing = briefing
        self._emit = emit
        self.steps: List[Dict[str, Any]] = []
        self.charts: List[Dict[str, Any]] = []
        self.findings: List[Dict[str, str]] = []
        self.usage: Dict[str, Dict[str, int]] = {}
        self.answer = ""
        self._next_step = 0
        self._started = time.monotonic()

    # ------------------------------------------------------------------ reporting

    def _step(self, agent: str, kind: str, title: str, parent: Optional[str] = None, detail: Optional[dict] = None) -> Dict[str, Any]:
        self._next_step += 1
        choice = self.team.of(agent)
        step = {
            "id": str(self._next_step),
            "parent": parent,
            "agent": agent,
            "agent_name": ROLE_BY_KEY[agent].name,
            "model": choice.model,
            "kind": kind,
            "title": title,
            "detail": detail or {},
            "status": "running",
            "ms": None,
            "_t0": time.monotonic(),
        }
        self.steps.append(step)
        self._emit({"type": "step", "step": _public(step)})
        return step

    def _update(self, step: Dict[str, Any], **changes: Any) -> None:
        detail = changes.pop("detail", None)
        step.update(changes)
        if detail:
            step["detail"] = {**step["detail"], **detail}
        self._emit({"type": "step", "step": _public(step)})

    def _finish(self, step: Dict[str, Any], ok: bool = True, **changes: Any) -> None:
        if step["status"] != "running":
            return
        step["ms"] = int((time.monotonic() - step["_t0"]) * 1000)
        self._update(step, status="done" if ok else "error", **changes)

    def _count(self, message: Any) -> None:
        usage = getattr(message, "usage", None)
        if usage is None:
            return
        bucket = self.usage.setdefault(message.model, {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0})
        bucket["input"] += usage.input_tokens or 0
        bucket["output"] += usage.output_tokens or 0
        bucket["cache_read"] += getattr(usage, "cache_read_input_tokens", 0) or 0
        bucket["cache_write"] += getattr(usage, "cache_creation_input_tokens", 0) or 0

    def summary(self) -> Dict[str, Any]:
        """What is kept with the answer, and sent with the closing event."""
        return {
            "steps": [_public(s) for s in self.steps],
            "charts": self.charts,
            "findings": self.findings,
            "usage": self.usage,
            "cost_usd": estimate_cost(self.usage),
            "ms": int((time.monotonic() - self._started) * 1000),
        }

    # --------------------------------------------------------------- one model call

    async def _call(
        self,
        role: str,
        system: list,
        messages: list,
        tools: list,
        max_tokens: int,
        on_event: Callable[[Any, Any], None],
    ) -> Any:
        """Stream one request to the model chosen for `role` and return the finished message."""
        choice = self.team.of(role)
        request: Dict[str, Any] = dict(
            model=choice.model,
            max_tokens=max_tokens,
            system=system,
            messages=messages,
            tools=tools,
            thinking={"type": "adaptive", "display": "summarized"},
            output_config={"effort": choice.effort},
            # Marks the end of the conversation so far as reusable, so each further round of
            # the same answer re-reads it at the cached price.
            cache_control={"type": "ephemeral"},
        )
        if choice.model not in NO_FALLBACK:
            # If a safety classifier declines the request, the API retries it on the model
            # Anthropic recommends for that case instead of returning nothing.
            request.update(betas=[FALLBACK_BETA], fallbacks="default")

        bad_json = 0
        plain = False
        while True:
            started = False

            def relay(event: Any, stream: Any) -> None:
                nonlocal started
                started = True
                on_event(event, stream)

            try:
                async with self.client.beta.messages.stream(**request) as stream:
                    async for event in stream:
                        relay(event, stream)
                    message = await stream.get_final_message()
                self._count(message)
                return message
            except ValueError:
                # A tool input arrived as JSON the SDK could not read at all. Ask again, a couple of times.
                bad_json += 1
                if bad_json > 2:
                    raise
            except anthropic.BadRequestError as err:
                # The request itself was turned down before anything came back. The extras (fallback
                # on a declined request, prompt caching, early tool-input streaming) are worth having
                # but not worth failing over, so ask once more without them.
                if plain or started:
                    raise
                plain = True
                logger.warning("Claude rejected the request for %s (%s); retrying without optional features", choice.model, err.message)
                request = _plain(request)

    # ------------------------------------------------------------------ coordinator

    async def run(self, history: List[Dict[str, str]]) -> str:
        tools = [ASK_ANALYST, SHOW_CHART]
        if self.team.web_search:
            tools.insert(1, ASK_RESEARCHER)
        system = prompts.coordinator_system(self.briefing, self.team.web_search)
        messages: List[Dict[str, Any]] = [dict(turn) for turn in history]

        for _ in range(MAX_ROUNDS + 2):
            open_steps: Dict[int, Dict[str, Any]] = {}   # content block index -> its step
            writing: Dict[str, Any] = {"step": None, "text": ""}

            def on_event(event: Any, stream: Any) -> None:
                kind = event.type
                if kind == "content_block_start":
                    block = event.content_block
                    if block.type == "thinking":
                        open_steps[event.index] = self._step("coordinator", "thinking", "Thinking it through")
                    elif block.type == "tool_use":
                        open_steps[event.index] = self._tool_step(block.name)
                elif kind == "thinking":
                    step = open_steps.get(_index_of(stream, "thinking"))
                    if step is not None and event.thinking:
                        step["detail"]["text"] = step["detail"].get("text", "") + event.thinking
                        self._emit({"type": "step_text", "id": step["id"], "delta": event.thinking})
                elif kind == "text":
                    if writing["step"] is None:
                        writing["step"] = self._step("coordinator", "write", "Writing the answer")
                    writing["text"] += event.text
                    self._emit({"type": "text", "delta": event.text})
                elif kind == "content_block_stop":
                    step = open_steps.get(event.index)
                    if step is not None and step["kind"] == "thinking":
                        self._finish(step)

            message = await self._call("coordinator", system, messages, tools, 16000, on_event)
            tool_uses = [b for b in message.content if b.type == "tool_use"]

            if message.stop_reason == "refusal":
                self._close_round(open_steps, writing, ok=False)
                self.answer = writing["text"] or "I can't help with that request."
                if not writing["text"]:
                    self._emit({"type": "text", "delta": self.answer})
                return self.answer

            if not tool_uses or message.stop_reason == "max_tokens":
                # The answer. (A reply cut off at the token limit is still the best there is.)
                self._close_round(open_steps, writing, ok=not tool_uses)
                self.answer = "".join(b.text for b in message.content if b.type == "text").strip() or writing["text"].strip()
                return self.answer

            # The model is not done: whatever it wrote this round was a remark on the way, not the answer.
            if writing["step"] is not None:
                self._emit({"type": "text_reset"})
                self._finish(writing["step"], kind="note", title=_clip(writing["text"], 160), detail={"text": writing["text"]})

            steps_by_tool = {
                block.id: open_steps.get(index)
                for index, block in enumerate(message.content)
                if block.type == "tool_use"
            }
            results = await asyncio.gather(*(self._coordinator_tool(b, steps_by_tool.get(b.id)) for b in tool_uses))
            messages.append({"role": "assistant", "content": message.content})
            messages.append({"role": "user", "content": list(results)})

        self.answer = "I could not finish working that out. Try asking in a narrower way."
        self._emit({"type": "text", "delta": self.answer})
        return self.answer

    def _close_round(self, open_steps: Dict[int, Dict[str, Any]], writing: Dict[str, Any], ok: bool) -> None:
        for step in open_steps.values():
            self._finish(step, ok=ok)
        if writing["step"] is not None:
            self._finish(writing["step"], ok=ok)

    def _tool_step(self, tool_name: str) -> Dict[str, Any]:
        if tool_name == "ask_data_analyst":
            return self._step("analyst", "agent", "Data analyst is getting a question")
        if tool_name == "ask_market_researcher":
            return self._step("researcher", "agent", "Market researcher is getting a question")
        return self._step("coordinator", "chart", "Drawing a chart")

    async def _coordinator_tool(self, block: Any, step: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        step = step or self._tool_step(block.name)
        args = block.input if isinstance(block.input, dict) else {}
        try:
            if block.name == "show_chart":
                content = self._show_chart(args, step)
            else:
                question = args.get("question")
                if not isinstance(question, str) or not question.strip():
                    raise _ToolError(json.dumps({"INVALID_JSON": json.dumps(block.input, default=str)}))
                question = question.strip()
                self._update(step, title=_clip(question, 200))
                if block.name == "ask_data_analyst":
                    content = await self._analyst(question, step)
                elif block.name == "ask_market_researcher" and self.team.web_search:
                    content = await self._researcher(question, step)
                else:
                    raise _ToolError(f"There is no tool called {block.name}.")
            return {"type": "tool_result", "tool_use_id": block.id, "content": content}
        except _ToolError as err:
            self._finish(step, ok=False, detail={"error": str(err)})
            return {"type": "tool_result", "tool_use_id": block.id, "content": str(err), "is_error": True}

    def _show_chart(self, args: Dict[str, Any], step: Dict[str, Any]) -> str:
        chart = _valid_chart(args)
        chart["currency"] = self.briefing.currency
        self.charts.append(chart)
        self._emit({"type": "chart", "chart": chart})
        self._finish(step, title=_clip(chart["title"], 160))
        return "The chart is on the user's screen, above your reply. Refer to it; do not repeat all of its figures in a table."

    # -------------------------------------------------------------------- analyst

    async def _analyst(self, question: str, agent_step: Dict[str, Any]) -> str:
        system = prompts.analyst_system(self.briefing)
        messages: List[Dict[str, Any]] = [{"role": "user", "content": question}]
        queries = 0
        report = ""

        for round_no in range(MAX_ROUNDS + 1):
            open_steps: Dict[int, Dict[str, Any]] = {}
            parent = agent_step["id"]

            def on_event(event: Any, stream: Any) -> None:
                kind = event.type
                if kind == "content_block_start":
                    block = event.content_block
                    if block.type == "thinking":
                        open_steps[event.index] = self._step("analyst", "thinking", "Working out how to find it", parent)
                    elif block.type == "tool_use":
                        open_steps[event.index] = self._step("analyst", "sql", "Writing a query", parent)
                    elif block.type == "text":
                        open_steps[event.index] = self._step("analyst", "write", "Writing up what it found", parent)
                elif kind == "thinking":
                    step = open_steps.get(_index_of(stream, "thinking"))
                    if step is not None and event.thinking:
                        step["detail"]["text"] = step["detail"].get("text", "") + event.thinking
                        self._emit({"type": "step_text", "id": step["id"], "delta": event.thinking})
                elif kind == "content_block_delta" and event.delta.type == "input_json_delta":
                    step = open_steps.get(event.index)
                    partial = _block_input(stream, event.index)
                    if step is not None and partial:
                        purpose, sql = partial.get("purpose"), partial.get("sql")
                        if isinstance(purpose, str) and purpose and step["title"] != purpose:
                            step["title"] = _clip(purpose, 160)
                        if isinstance(sql, str):
                            step["detail"]["sql"] = sql
                        # The query arrives a few characters at a time; a handful of updates a second is plenty.
                        if time.monotonic() - step.get("_shown", 0) > 0.12:
                            step["_shown"] = time.monotonic()
                            self._emit({"type": "step", "step": _public(step)})
                elif kind == "content_block_stop":
                    step = open_steps.get(event.index)
                    if step is not None and step["kind"] != "sql":
                        self._finish(step)

            message = await self._call("analyst", system, messages, [RUN_SQL], 8000, on_event)
            tool_uses = [b for b in message.content if b.type == "tool_use"]
            text = "".join(b.text for b in message.content if b.type == "text").strip()

            if message.stop_reason == "refusal" or not tool_uses or message.stop_reason == "max_tokens" or round_no == MAX_ROUNDS:
                for step in open_steps.values():
                    self._finish(step, ok=not tool_uses and message.stop_reason != "refusal")
                report = text or "The data analyst could not answer that."
                break

            steps_by_tool = {b.id: open_steps.get(i) for i, b in enumerate(message.content) if b.type == "tool_use"}
            results = []
            for block in tool_uses:
                queries += 1
                results.append(await self._run_sql(block, steps_by_tool.get(block.id) or self._step("analyst", "sql", "Running a query", parent)))
            messages.append({"role": "assistant", "content": message.content})
            if round_no == MAX_ROUNDS - 1:
                results.append({"type": "text", "text": "That was the last query you can run. Write your report from what you have."})
            messages.append({"role": "user", "content": results})

        self.findings.append({"agent": "Data analyst", "question": question, "report": report})
        self._finish(agent_step, detail={"summary": f"{queries} quer{'y' if queries == 1 else 'ies'}", "report": report})
        return report

    async def _run_sql(self, block: Any, step: Dict[str, Any]) -> Dict[str, Any]:
        args = block.input if isinstance(block.input, dict) else {}
        sql, purpose = args.get("sql"), args.get("purpose")
        if not isinstance(sql, str) or not sql.strip():
            # With eager streaming the input is not validated by the API, so a broken one can arrive here.
            self._finish(step, ok=False, detail={"error": "The query did not arrive in a readable form."})
            return {
                "type": "tool_result", "tool_use_id": block.id, "is_error": True,
                "content": json.dumps({"INVALID_JSON": json.dumps(block.input, default=str)}),
            }
        title = _clip(purpose, 160) if isinstance(purpose, str) and purpose.strip() else "Running a query"
        self._update(step, title=title, detail={"sql": sql})
        try:
            result = await asyncio.to_thread(run_user_sql, self.user_id, sql)
        except SqlRejected as err:
            self._finish(step, ok=False, detail={"error": str(err)})
            return {"type": "tool_result", "tool_use_id": block.id, "content": str(err), "is_error": True}
        self._finish(step, detail={
            "columns": result.columns,
            "rows": result.rows[:PREVIEW_ROWS],
            "row_count": len(result.rows),
            "truncated": result.truncated,
        })
        return {"type": "tool_result", "tool_use_id": block.id, "content": result.as_text()}

    # ----------------------------------------------------------------- researcher

    async def _researcher(self, question: str, agent_step: Dict[str, Any]) -> str:
        system = prompts.researcher_system(self.briefing)
        messages: List[Dict[str, Any]] = [{"role": "user", "content": question}]
        parent = agent_step["id"]
        sources: List[Dict[str, str]] = []
        searches = 0
        report = ""

        for _ in range(MAX_ROUNDS):
            open_steps: Dict[int, Dict[str, Any]] = {}
            last_search: Dict[str, Any] = {"step": None}

            def on_event(event: Any, stream: Any) -> None:
                nonlocal searches
                kind = event.type
                if kind == "content_block_start":
                    block = event.content_block
                    if block.type == "thinking":
                        open_steps[event.index] = self._step("researcher", "thinking", "Deciding what to look up", parent)
                    elif block.type == "server_tool_use":
                        if block.name == "web_search":
                            searches += 1
                            open_steps[event.index] = last_search["step"] = self._step("researcher", "search", "Searching the web", parent)
                        else:
                            open_steps[event.index] = self._step("researcher", "sift", "Sifting through the results", parent)
                    elif block.type == "web_search_tool_result":
                        found = _search_results(block)
                        sources.extend(s for s in found if s not in sources)
                        if last_search["step"] is not None:
                            self._finish(last_search["step"], detail={"sources": found[:6]})
                    elif block.type == "text":
                        if not any(s["kind"] == "write" and s["status"] == "running" for s in open_steps.values()):
                            open_steps[event.index] = self._step("researcher", "write", "Writing up what it found", parent)
                elif kind == "thinking":
                    step = open_steps.get(_index_of(stream, "thinking"))
                    if step is not None and event.thinking:
                        step["detail"]["text"] = step["detail"].get("text", "") + event.thinking
                        self._emit({"type": "step_text", "id": step["id"], "delta": event.thinking})
                elif kind == "content_block_stop":
                    step = open_steps.get(event.index)
                    if step is None:
                        return
                    if step["kind"] == "search":
                        query = (_block_input(stream, event.index) or {}).get("query")
                        if isinstance(query, str) and query:
                            self._update(step, title=_clip(f"Searching: {query}", 160))
                    elif step["kind"] in ("thinking", "sift"):
                        self._finish(step)

            try:
                message = await self._call("researcher", system, messages, [WEB_SEARCH], 8000, on_event)
            except (anthropic.BadRequestError, anthropic.PermissionDeniedError) as err:
                # Most often: web search is not switched on for this API key's organisation.
                for step in open_steps.values():
                    self._finish(step, ok=False)
                raise _ToolError(f"The market researcher could not search the web: {_clip(err.message, 300)}") from None

            for step in open_steps.values():
                self._finish(step)
            if message.stop_reason == "pause_turn":
                # A long search paused part-way: hand the turn back so the server carries on.
                messages.append({"role": "assistant", "content": message.content})
                continue
            report = "".join(b.text for b in message.content if b.type == "text").strip()
            break

        report = report or "The market researcher found nothing reliable."
        self.findings.append({"agent": "Market researcher", "question": question, "report": report})
        self._finish(agent_step, detail={
            "summary": f"{searches} search{'' if searches == 1 else 'es'}",
            "report": report,
            "sources": sources[:10],
        })
        return report

    # --------------------------------------------------------------------- helper

    async def title_and_followups(self, question: str, answer: str, want_title: bool) -> Dict[str, Any]:
        """A name for the conversation and three things to ask next. Never worth failing the answer over."""
        choice = self.team.of("helper")
        try:
            message = await self.client.messages.create(
                model=choice.model,
                max_tokens=2000,
                system=prompts.HELPER,
                messages=[{"role": "user", "content": f"Question:\n{question}\n\nAnswer:\n{answer[:4000]}"}],
                output_config={
                    "effort": choice.effort,
                    "format": {
                        "type": "json_schema",
                        "schema": {
                            "type": "object",
                            "properties": {
                                "title": {"type": "string"},
                                "followups": {"type": "array", "items": {"type": "string"}},
                            },
                            "required": ["title", "followups"],
                            "additionalProperties": False,
                        },
                    },
                },
            )
            self._count(message)
            if message.stop_reason == "refusal":
                return {}
            data = json.loads(next(b.text for b in message.content if b.type == "text"))
            followups = [f.strip() for f in data.get("followups", []) if isinstance(f, str) and f.strip()][:3]
            title = data.get("title") if want_title and isinstance(data.get("title"), str) else None
            return {"title": _clip(title.strip().strip('"'), 80) if title else None, "followups": followups}
        except Exception as err:
            logger.warning("assistant helper failed: %s", err)
            return {}


# ---------------------------------------------------------------------------- pieces

class _ToolError(Exception):
    """A tool could not do what was asked. The message goes back to the model as the tool's result."""


def _plain(request: Dict[str, Any]) -> Dict[str, Any]:
    """The same request with only the essentials: no beta features, caching hints or eager tool streaming."""
    kept = {k: v for k, v in request.items() if k not in ("betas", "fallbacks", "cache_control")}
    kept["tools"] = [
        {k: v for k, v in tool.items() if k != "eager_input_streaming"} if "input_schema" in tool else tool
        for tool in request.get("tools") or []
    ]
    kept["system"] = [{k: v for k, v in block.items() if k != "cache_control"} for block in request.get("system") or []]
    return kept


def _public(step: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in step.items() if not k.startswith("_")}


def _clip(text: Any, limit: int) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _index_of(stream: Any, block_type: str) -> Optional[int]:
    """Index of the block now being streamed, if it is of this type (the helper events do not carry it)."""
    content = stream.current_message_snapshot.content
    if content and content[-1].type == block_type:
        return len(content) - 1
    return None


def _block_input(stream: Any, index: int) -> Optional[dict]:
    content = stream.current_message_snapshot.content
    if index < len(content):
        value = getattr(content[index], "input", None)
        return value if isinstance(value, dict) else None
    return None


def _search_results(block: Any) -> List[Dict[str, str]]:
    content = getattr(block, "content", None)
    if not isinstance(content, list):   # an error comes back as a single object, not a list
        return []
    found = []
    for item in content:
        url, title = getattr(item, "url", None), getattr(item, "title", None)
        if isinstance(url, str) and url.startswith(("http://", "https://")):
            found.append({"title": _clip(title or url, 120), "url": url})
    return found


def _valid_chart(args: Dict[str, Any]) -> Dict[str, Any]:
    kind, title, labels, series = args.get("kind"), args.get("title"), args.get("labels"), args.get("series")
    if kind not in CHART_KINDS:
        raise _ToolError(f"kind must be one of: {', '.join(CHART_KINDS)}.")
    if not isinstance(title, str) or not title.strip():
        raise _ToolError("The chart needs a title.")
    if not isinstance(labels, list) or not 1 <= len(labels) <= 60 or not all(isinstance(x, (str, int, float)) for x in labels):
        raise _ToolError("labels must be a list of 1 to 60 names.")
    if not isinstance(series, list) or not 1 <= len(series) <= 6:
        raise _ToolError("series must be a list of 1 to 6 series.")
    clean = []
    for s in series:
        values = s.get("values") if isinstance(s, dict) else None
        if not isinstance(values, list) or len(values) != len(labels):
            raise _ToolError("Every series needs exactly one value per label.")
        if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in values):
            raise _ToolError("Series values must be numbers.")
        clean.append({"name": _clip(s.get("name") or "Series", 60), "values": [float(v) for v in values]})
    if kind == "donut" and (len(clean) != 1 or any(v < 0 for v in clean[0]["values"])):
        raise _ToolError("A donut takes one series of positive values. Use a bar chart for this.")
    unit = args.get("unit") if args.get("unit") in CHART_UNITS else "number"
    return {"kind": kind, "title": _clip(title, 140), "labels": [_clip(x, 40) for x in labels], "series": clean, "unit": unit}


def friendly_error(err: BaseException) -> str:
    """What to tell the user when Claude could not be reached or refused the request."""
    if isinstance(err, anthropic.AuthenticationError):
        return "Claude refused the API key. Check ANTHROPIC_API_KEY in the server's settings."
    if isinstance(err, anthropic.PermissionDeniedError):
        return "This API key is not allowed to use the chosen model. Pick another one in Settings, under Assistant."
    if isinstance(err, anthropic.NotFoundError):
        return "The chosen Claude model is not available to this API key. Pick another one in Settings, under Assistant."
    if isinstance(err, anthropic.RateLimitError):
        return "Claude is limiting requests right now. Wait a minute and ask again."
    if isinstance(err, anthropic.BadRequestError):
        return f"Claude did not accept the request: {_clip(err.message, 300)}"
    if isinstance(err, anthropic.APIStatusError):
        return "Claude is having trouble right now. Try again in a moment."
    if isinstance(err, anthropic.APIConnectionError):
        return "The server could not reach Claude. Try again in a moment."
    return "Something went wrong while working on that. Try again."
