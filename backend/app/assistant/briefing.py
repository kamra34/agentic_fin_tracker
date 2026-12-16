"""
What the assistant is told about the user before it starts: who they are, today's date, the
exact names they use (categories, accounts, income sources, savings accounts) and the headline
numbers. Knowing the real names is what lets it match "food" to "Groceries" and "Restaurants"
instead of failing on a name that is not spelled exactly as stored.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.account import Account
from app.models.category import Category, Subcategory
from app.models.expense import Expense, ExpenseTemplate
from app.models.income import IncomeTemplate, MonthlyIncome
from app.models.user import User
from app.services.overview_service import OverviewService
from app.services.savings_service import SavingsService


@dataclass
class Briefing:
    """`names` goes to every specialist; `numbers` is for the coordinator only."""
    user_name: str
    currency: str
    today: date
    names: str
    numbers: str


def _money(value: Any) -> str:
    try:
        return f"{float(value or 0):,.0f}".replace(",", " ")
    except (TypeError, ValueError):
        return "0"


def _today_for(user: User) -> datetime:
    try:
        return datetime.now(ZoneInfo(user.timezone or "UTC"))
    except Exception:
        # An unknown zone name, or a server with no time zone data at all.
        return datetime.now(timezone.utc)


def build_briefing(db: Session, user_id: int) -> Briefing:
    user = db.get(User, user_id)
    now = _today_for(user)
    today = now.date()
    currency = user.currency or "SEK"

    # ---- the names the user actually uses
    categories = (
        db.query(Category).filter(Category.user_id == user_id).order_by(Category.category_type, Category.name).all()
    )
    subs_by_category: Dict[int, List[str]] = {}
    if categories:
        for s in db.query(Subcategory).filter(Subcategory.category_id.in_([c.id for c in categories])).order_by(Subcategory.name):
            subs_by_category.setdefault(s.category_id, []).append(s.name + ("" if s.is_active is not False else " (inactive)"))
    accounts = db.query(Account).filter(Account.user_id == user_id).order_by(Account.name).all()
    income_sources = db.query(IncomeTemplate).filter(IncomeTemplate.user_id == user_id).order_by(IncomeTemplate.source_name).all()
    recurring = db.query(ExpenseTemplate).filter(ExpenseTemplate.user_id == user_id).order_by(ExpenseTemplate.amount.desc()).all()
    savings = SavingsService.get_accounts_with_stats(db, user_id)
    first_expense, last_expense, expense_count = (
        db.query(func.min(Expense.date), func.max(Expense.date), func.count(Expense.id)).filter(Expense.user_id == user_id).one()
    )
    first_income, last_income = (
        db.query(func.min(MonthlyIncome.month), func.max(MonthlyIncome.month)).filter(MonthlyIncome.user_id == user_id).one()
    )

    lines: List[str] = [
        f"User: {user.full_name}. Currency: {currency} (every amount in the data is already in {currency}).",
        f"Today is {now.strftime('%A %d %B %Y')} ({today.isoformat()}), timezone {user.timezone or 'UTC'}. "
        f"The current month is {today.strftime('%Y-%m')}.",
    ]
    household = [
        f"{user.household_members} people in the household" if user.household_members else None,
        f"{user.num_vehicles} vehicle(s)" if user.num_vehicles is not None else None,
        f"housing: {user.housing_type}" if user.housing_type else None,
        f"{user.house_size_sqm} m² home" if user.house_size_sqm else None,
    ]
    if any(household):
        lines.append("Household: " + ", ".join(h for h in household if h) + ".")
    goals = [
        f"monthly income goal {_money(user.monthly_income_goal)}" if user.monthly_income_goal else None,
        f"monthly savings goal {_money(user.monthly_savings_goal)}" if user.monthly_savings_goal else None,
    ]
    if any(goals):
        lines.append("Goals: " + ", ".join(g for g in goals if g) + ".")

    lines.append("")
    lines.append("Expense categories, each with its subcategories (an expense's name is its subcategory):")
    expense_categories = [c for c in categories if (c.category_type or "expense") != "income"]
    for c in expense_categories:
        subs = ", ".join(subs_by_category.get(c.id, [])) or "no subcategories"
        lines.append(f"- {c.name}{'' if c.is_active is not False else ' (inactive)'}: {subs}")
    if not expense_categories:
        lines.append("- none yet")
    income_categories = [c.name for c in categories if (c.category_type or "expense") == "income"]
    if income_categories:
        lines.append("Income categories: " + ", ".join(income_categories) + ".")

    lines.append("")
    lines.append("Accounts money is paid from or into: " + (
        ", ".join(f"{a.name} (owner {a.owner_name})" for a in accounts) or "none yet") + ".")
    lines.append("Recurring income sources: " + (
        ", ".join(
            f"{s.source_name} {_money(s.current_amount)}/month{'' if s.is_active is not False else ' (inactive)'}"
            for s in income_sources
        ) or "none yet") + ".")
    if recurring:
        shown = recurring[:60]
        lines.append("Recurring bills: " + ", ".join(
            f"{t.name} {_money(t.amount)}{'' if t.is_active is not False else ' (inactive)'}" for t in shown
        ) + (f", and {len(recurring) - len(shown)} smaller ones" if len(recurring) > len(shown) else "") + ".")
    else:
        lines.append("Recurring bills: none yet.")
    lines.append("Savings and investment accounts: " + (
        ", ".join(
            f"{s['name']} ({s['account_type']}, {'investment' if s.get('is_investment', 1) else 'cash buffer'})"
            for s in savings
        ) or "none yet") + ".")

    lines.append("")
    if expense_count:
        lines.append(f"Expense records run from {first_expense} to {last_expense} ({expense_count} in total).")
    else:
        lines.append("There are no expense records yet.")
    if first_income:
        lines.append(f"Recorded income runs from {first_income} to {last_income}.")
    names = "\n".join(lines)

    return Briefing(
        user_name=user.full_name or "",
        currency=currency,
        today=today,
        names=names,
        numbers=_numbers(db, user, today, currency),
    )


def _numbers(db: Session, user: User, today: date, currency: str) -> str:
    """The same headline figures the Home page shows, so simple questions need no lookup."""
    try:
        o = OverviewService(db).get_overview(user, today=today)
    except Exception:
        return "The headline figures could not be worked out just now; ask the data analyst for anything you need."
    m, r, w, h = o["month"], o["recurring"], o["wealth"]["summary"], o["health"]
    lines = [
        f"All amounts in {currency}.",
        f"This month so far ({today.strftime('%B %Y')}, day {m['day']} of {m['days_in_month']}): "
        f"income recorded {_money(m['income'])}, paid {_money(m['spent'])}, "
        f"still to pay {_money(m['planned'])} across {m['unpaid_count']} planned expenses, "
        f"left after both {_money(m['income'] - m['spent'] - m['planned'])}. Last month's paid total was {_money(m['prev_spent'])}; "
        f"the usual full month (average of the last three) is {_money(m['avg3_spent'])}.",
        f"Every month, from the recurring plan: income {_money(r['income_total'])} from {r['income_count']} sources, "
        f"recurring bills {_money(r['expense_total'])} across {r['expense_count']} bills, "
        f"net {_money(r['income_total'] - r['expense_total'])}.",
        f"Savings and investments in total: net worth {_money(w['total_value'])}, of which investments "
        f"{_money(w.get('investment_value'))} ({_money(w['total_invested'])} put in, return {_money(w['total_profit_loss'])}, "
        f"{w['profit_loss_percentage']}%) and cash buffer {_money(w.get('total_buffer'))}.",
        f"Money health score {h['score']} of 100: savings rate {_pct(h.get('savings_rate'))} over the last three full months, "
        f"recurring bills are {_pct(h.get('fixed_cost_ratio'))} of recurring income, "
        f"the cash buffer covers {h.get('buffer_months') if h.get('buffer_months') is not None else 'an unknown number of'} months of usual spending.",
    ]
    categories = [c for c in m.get("categories", []) if c.get("amount")]
    if categories:
        lines.append("Paid this month by category: " + ", ".join(f"{c['name']} {_money(c['amount'])}" for c in categories[:12]) + ".")
    series = o.get("series") or []
    if series:
        lines.append("Last 12 months (income / paid expenses): " + "; ".join(
            f"{s['year']}-{s['month']:02d}: {_money(s['income'])} / {_money(s['expenses'])}" for s in series
        ) + ".")
    return "\n".join(lines)


def _pct(value: Optional[float]) -> str:
    return "unknown" if value is None else f"{value:.0f}%"
