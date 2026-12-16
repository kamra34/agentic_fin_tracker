"""
Who is on the assistant's team, which Claude model each one runs on, and where that is stored.

The defaults below are what the app uses until an admin changes them in Settings. The
choice is saved in the `assistant_settings` table, so it survives restarts and deploys.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models.assistant import AssistantSetting

# The Claude models an admin can pick from. Prices are US dollars per million tokens and
# are only used for the rough cost shown under an answer.
MODELS: List[Dict[str, Any]] = [
    {"id": "claude-fable-5-2", "name": "Claude Fable 5.2", "note": "Most capable. Slowest and most expensive.", "input": 8.0, "output": 40.0},
    {"id": "claude-opus-5-5", "name": "Claude Opus 5.5", "note": "Strong reasoning and advice.", "input": 4.0, "output": 20.0},
    {"id": "claude-sonnet-5-5", "name": "Claude Sonnet 5.5", "note": "Fast and capable. Good for querying and research.", "input": 2.0, "output": 10.0},
    {"id": "claude-haiku-5-5", "name": "Claude Haiku 5.5", "note": "Fastest and cheapest. Best for small jobs.", "input": 0.10, "output": 0.50},
]
MODEL_IDS = frozenset(m["id"] for m in MODELS)
PRICES = {m["id"]: (m["input"], m["output"]) for m in MODELS}

EFFORTS: List[Dict[str, str]] = [
    {"id": "low", "name": "Low", "note": "Quickest. Fine for simple jobs."},
    {"id": "medium", "name": "Medium", "note": "Balanced."},
    {"id": "high", "name": "High", "note": "Thinks harder. Slower."},
    {"id": "xhigh", "name": "Extra high", "note": "For the hardest questions. Slow."},
    {"id": "max", "name": "Maximum", "note": "No holding back. Slowest and most expensive."},
]
EFFORT_IDS = frozenset(e["id"] for e in EFFORTS)

# Claude Haiku 5.5 has no server-side fallback when a request is declined; the others do.
NO_FALLBACK = frozenset({"claude-haiku-5-5"})


@dataclass(frozen=True)
class Role:
    key: str
    name: str
    job: str
    model: str
    effort: str


ROLES: List[Role] = [
    Role("coordinator", "Coordinator",
         "Reads your question, decides who to ask, and writes the answer and any advice.",
         "claude-opus-5-5", "medium"),
    Role("analyst", "Data analyst",
         "Looks things up in your expenses, income and savings by writing database queries.",
         "claude-sonnet-5-5", "medium"),
    Role("researcher", "Market researcher",
         "Searches the web for current prices, rates and products.",
         "claude-sonnet-5-5", "low"),
    Role("helper", "Helper",
         "Small jobs: names each conversation and suggests follow-up questions.",
         "claude-haiku-5-5", "low"),
]
ROLE_BY_KEY = {r.key: r for r in ROLES}

_KEY = "team"


@dataclass(frozen=True)
class RoleChoice:
    model: str
    effort: str


@dataclass(frozen=True)
class TeamSettings:
    roles: Dict[str, RoleChoice]
    web_search: bool

    def of(self, key: str) -> RoleChoice:
        return self.roles[key]


def _clean(stored: Any) -> TeamSettings:
    """Stored settings, with anything missing or no longer valid replaced by the default."""
    stored = stored if isinstance(stored, dict) else {}
    saved_roles = stored.get("roles") if isinstance(stored.get("roles"), dict) else {}
    roles: Dict[str, RoleChoice] = {}
    for role in ROLES:
        saved = saved_roles.get(role.key) if isinstance(saved_roles.get(role.key), dict) else {}
        model = saved.get("model") if saved.get("model") in MODEL_IDS else role.model
        effort = saved.get("effort") if saved.get("effort") in EFFORT_IDS else role.effort
        roles[role.key] = RoleChoice(model, effort)
    return TeamSettings(roles=roles, web_search=stored.get("web_search", True) is not False)


def load_settings(db: Session) -> TeamSettings:
    try:
        row = db.get(AssistantSetting, _KEY)
    except Exception:
        # The table is created at start-up; if that has not happened, the defaults still work.
        db.rollback()
        row = None
    return _clean(row.value if row else None)


def save_settings(db: Session, roles: Dict[str, Dict[str, str]], web_search: bool) -> TeamSettings:
    value = {
        "roles": {key: {"model": choice["model"], "effort": choice["effort"]} for key, choice in roles.items()},
        "web_search": bool(web_search),
    }
    cleaned = _clean(value)
    value = {
        "roles": {key: {"model": c.model, "effort": c.effort} for key, c in cleaned.roles.items()},
        "web_search": cleaned.web_search,
    }
    row = db.get(AssistantSetting, _KEY)
    if row:
        row.value = value
    else:
        db.add(AssistantSetting(key=_KEY, value=value))
    db.commit()
    return cleaned


def estimate_cost(usage_by_model: Dict[str, Dict[str, int]]) -> float:
    """Rough cost in US dollars from token counts. Web searches are billed separately and not included."""
    total = 0.0
    for model, u in usage_by_model.items():
        price_in, price_out = PRICES.get(model, (0.0, 0.0))
        total += (
            u.get("input", 0) * price_in
            + u.get("cache_write", 0) * price_in * 1.25
            + u.get("cache_read", 0) * price_in * 0.1
            + u.get("output", 0) * price_out
        ) / 1_000_000
    return round(total, 4)
