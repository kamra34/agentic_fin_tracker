"""Overview: everything the home screen needs, computed from a handful of queries.

One request replaces the several the dashboard used to make. The numbers follow the
same rules as the Monthly page so the two always agree:

- "spent" counts PAID expenses only (status is True); unpaid ones are "planned".
- income has no paid/unpaid state, so net = all income - paid expenses.
- a savings account is worth its latest value update (see SavingsService).
"""
from calendar import monthrange
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.account import Account
from app.models.category import Category, Subcategory
from app.models.expense import Expense, ExpenseTemplate
from app.models.income import IncomeTemplate, MonthlyIncome
from app.models.savings import SavingsAccount, SavingsTransaction
from app.models.user import User
from app.services.savings_service import SavingsService


def _shift_month(year: int, month: int, delta: int) -> Tuple[int, int]:
    """(year, month) moved by `delta` months."""
    index = year * 12 + (month - 1) + delta
    return index // 12, index % 12 + 1


def _month_key(year: int, month: int) -> str:
    return f"{year}-{month:02d}"


class OverviewService:
    def __init__(self, db: Session):
        self.db = db

    # ------------------------------------------------------------------ expenses

    def _expense_rows(self, user_id: int, start: date, end: date) -> List[Dict[str, Any]]:
        rows = (
            self.db.query(
                Expense.id,
                Expense.date,
                Expense.amount,
                Expense.status,
                Expense.category_id,
                Expense.subcategory,
                Expense.account_id,
                Category.name.label("category_name"),
                Subcategory.name.label("subcategory_name"),
                Account.name.label("account_name"),
            )
            .outerjoin(Category, Expense.category_id == Category.id)
            .outerjoin(Subcategory, Expense.subcategory_id == Subcategory.id)
            .outerjoin(Account, Expense.account_id == Account.id)
            .filter(Expense.user_id == user_id, Expense.date >= start, Expense.date <= end)
            .all()
        )
        return [
            {
                "id": r.id,
                "date": r.date,
                "amount": float(r.amount or 0),
                "paid": r.status is True,
                "category_id": r.category_id,
                "category_name": r.category_name or "Uncategorized",
                "subcategory_name": r.subcategory_name or r.subcategory,
                "account_id": r.account_id,
                "account_name": r.account_name,
            }
            for r in rows
        ]

    # ------------------------------------------------------------------- savings

    def savings_history(self, user_id: int, months: int = 24, today: Optional[date] = None) -> List[Dict[str, Any]]:
        """Month-end portfolio value and invested capital for the last `months` months.

        For each account the value at a month end is its latest value update on or before
        that date. Before an account's first value update, money paid in is taken at face
        value. An account that has never had a value update is worth 0, exactly as in the
        portfolio summary, so the last point of this series matches the headline total.
        """
        today = today or date.today()
        accounts = (
            self.db.query(SavingsAccount.id, SavingsAccount.is_investment)
            .filter(SavingsAccount.user_id == user_id, SavingsAccount.is_active == 1)
            .all()
        )
        if not accounts:
            return []
        account_ids = [a.id for a in accounts]
        is_investment = {a.id: bool(a.is_investment) for a in accounts}

        txs = (
            self.db.query(
                SavingsTransaction.account_id,
                SavingsTransaction.transaction_type,
                SavingsTransaction.amount,
                SavingsTransaction.transaction_date,
            )
            .filter(SavingsTransaction.account_id.in_(account_ids))
            .order_by(SavingsTransaction.transaction_date.asc(), SavingsTransaction.id.asc())
            .all()
        )
        by_account: Dict[int, list] = defaultdict(list)
        for t in txs:
            by_account[t.account_id].append(t)
        has_value_update = {
            aid: any(t.transaction_type == "value_update" for t in items)
            for aid, items in by_account.items()
        }

        first_tx = min((t.transaction_date for t in txs), default=None)
        points = []
        for back in range(months - 1, -1, -1):
            y, m = _shift_month(today.year, today.month, -back)
            month_end = datetime(y, m, monthrange(y, m)[1], 23, 59, 59)
            if first_tx is None or month_end < first_tx.replace(day=1, hour=0, minute=0, second=0):
                continue  # nothing existed yet: leave the month out instead of plotting zeros
            cutoff = min(month_end, datetime.combine(today, datetime.max.time())) if back == 0 else month_end

            value = invested = buffer_value = investment_value = 0.0
            for aid in account_ids:
                net_in = 0.0
                latest_value = None
                for t in by_account.get(aid, []):
                    if t.transaction_date > cutoff:
                        break
                    if t.transaction_type == "deposit":
                        net_in += t.amount
                    elif t.transaction_type == "withdrawal":
                        net_in -= t.amount
                    elif t.transaction_type == "value_update":
                        latest_value = t.amount
                if latest_value is None:
                    latest_value = net_in if has_value_update.get(aid) else 0.0
                value += latest_value
                if is_investment[aid]:
                    invested += net_in
                    investment_value += latest_value
                else:
                    buffer_value += latest_value
            points.append({
                "year": y,
                "month": m,
                "value": round(value, 2),
                "invested": round(invested, 2),
                "investment_value": round(investment_value, 2),
                "buffer": round(buffer_value, 2),
            })
        return points

    def account_histories(self, account_ids: List[int], months: int = 12, today: Optional[date] = None) -> Dict[int, List[Dict[str, Any]]]:
        """Month-end value of each of the given savings accounts, oldest first, by the same
        rules as savings_history. Months before an account's first entry are left out."""
        today = today or date.today()
        if not account_ids:
            return {}
        txs = (
            self.db.query(
                SavingsTransaction.account_id,
                SavingsTransaction.transaction_type,
                SavingsTransaction.amount,
                SavingsTransaction.transaction_date,
            )
            .filter(SavingsTransaction.account_id.in_(account_ids))
            .order_by(SavingsTransaction.transaction_date.asc(), SavingsTransaction.id.asc())
            .all()
        )
        by_account: Dict[int, list] = defaultdict(list)
        for t in txs:
            by_account[t.account_id].append(t)

        result: Dict[int, List[Dict[str, Any]]] = {}
        for aid in account_ids:
            items = by_account.get(aid, [])
            points: List[Dict[str, Any]] = []
            if items:
                has_value_update = any(t.transaction_type == "value_update" for t in items)
                first = items[0].transaction_date.replace(day=1, hour=0, minute=0, second=0)
                for back in range(months - 1, -1, -1):
                    y, m = _shift_month(today.year, today.month, -back)
                    month_end = datetime(y, m, monthrange(y, m)[1], 23, 59, 59)
                    if month_end < first:
                        continue
                    cutoff = min(month_end, datetime.combine(today, datetime.max.time())) if back == 0 else month_end
                    net_in = 0.0
                    latest_value = None
                    for t in items:
                        if t.transaction_date > cutoff:
                            break
                        if t.transaction_type == "deposit":
                            net_in += t.amount
                        elif t.transaction_type == "withdrawal":
                            net_in -= t.amount
                        elif t.transaction_type == "value_update":
                            latest_value = t.amount
                    if latest_value is None:
                        latest_value = net_in if has_value_update else 0.0
                    points.append({"year": y, "month": m, "value": round(latest_value, 2), "invested": round(net_in, 2)})
            result[aid] = points
        return result

    # --------------------------------------------------------------- daily spend

    def daily_spend(self, user_id: int, days: int = 365, today: Optional[date] = None) -> List[Dict[str, Any]]:
        """Paid spending per calendar day (only days that have any), for the heatmap."""
        today = today or date.today()
        start = today - timedelta(days=days - 1)
        totals: Dict[date, List[float]] = defaultdict(lambda: [0.0, 0])
        for e in self._expense_rows(user_id, start, today):
            if e["paid"]:
                totals[e["date"]][0] += e["amount"]
                totals[e["date"]][1] += 1
        return [
            {"date": d.isoformat(), "total": round(v[0], 2), "count": v[1]}
            for d, v in sorted(totals.items())
        ]

    # ------------------------------------------------------------------ overview

    def get_overview(self, user: User, today: Optional[date] = None) -> Dict[str, Any]:
        today = today or date.today()
        user_id = user.id
        year, month = today.year, today.month
        days_in_month = monthrange(year, month)[1]

        # 13 months back so the 12-month series and the 3-month comparisons share one query.
        first_y, first_m = _shift_month(year, month, -12)
        window_start = date(first_y, first_m, 1)
        window_end = date(year, month, days_in_month)
        expenses = self._expense_rows(user_id, window_start, window_end)

        income_rows = (
            self.db.query(MonthlyIncome.month, MonthlyIncome.amount)
            .filter(MonthlyIncome.user_id == user_id, MonthlyIncome.month >= _month_key(first_y, first_m))
            .all()
        )
        income_by_month: Dict[str, float] = defaultdict(float)
        for r in income_rows:
            income_by_month[r.month] += float(r.amount or 0)

        # ---- per-month paid totals, per-category and per-day
        paid_by_month: Dict[str, float] = defaultdict(float)
        cat_by_month: Dict[str, Dict[Any, float]] = defaultdict(lambda: defaultdict(float))
        day_by_month: Dict[str, Dict[int, float]] = defaultdict(lambda: defaultdict(float))
        cat_names: Dict[Any, str] = {}
        for e in expenses:
            key = _month_key(e["date"].year, e["date"].month)
            cat_names[e["category_id"]] = e["category_name"]
            if not e["paid"]:
                continue
            paid_by_month[key] += e["amount"]
            cat_by_month[key][e["category_id"]] += e["amount"]
            day_by_month[key][e["date"].day] += e["amount"]

        this_key = _month_key(year, month)
        prev_keys = [_month_key(*_shift_month(year, month, -i)) for i in (1, 2, 3)]
        # Only months that actually have spending count toward "usual", so a new
        # account's first months are not averaged against empty history.
        usual_keys = [k for k in prev_keys if paid_by_month.get(k, 0) > 0]

        month_expenses = [e for e in expenses if e["date"].year == year and e["date"].month == month]
        spent = paid_by_month.get(this_key, 0.0)
        unpaid = [e for e in month_expenses if not e["paid"]]
        planned = sum(e["amount"] for e in unpaid)
        income = income_by_month.get(this_key, 0.0)

        prev_spent = paid_by_month.get(prev_keys[0], 0.0)
        avg3_spent = (sum(paid_by_month[k] for k in usual_keys) / len(usual_keys)) if usual_keys else 0.0

        def cumulative(key: str, days: int) -> List[float]:
            running, out = 0.0, []
            for d in range(1, days + 1):
                running += day_by_month[key].get(d, 0.0)
                out.append(round(running, 2))
            return out

        this_cumulative = cumulative(this_key, today.day)
        py, pm = _shift_month(year, month, -1)
        prev_cumulative = cumulative(prev_keys[0], monthrange(py, pm)[1])

        # ---- projection: how far through a usual month's spending are we by today?
        fractions = []
        for back, key in zip((1, 2, 3), prev_keys):
            total = paid_by_month.get(key, 0.0)
            if total <= 0:
                continue
            yy, mm = _shift_month(year, month, -back)
            upto = min(today.day, monthrange(yy, mm)[1])
            fractions.append(sum(v for d, v in day_by_month[key].items() if d <= upto) / total)
        projected = None
        if fractions:
            fraction = sum(fractions) / len(fractions)
            if fraction >= 0.15:
                projected = max(spent / fraction, spent + planned)
        if projected is None and avg3_spent:
            projected = max(avg3_spent, spent + planned)

        categories = []
        for cid in set(cat_by_month[this_key]) | {c for k in usual_keys for c in cat_by_month[k]}:
            amount = cat_by_month[this_key].get(cid, 0.0)
            prev = cat_by_month[prev_keys[0]].get(cid, 0.0)
            avg3 = (sum(cat_by_month[k].get(cid, 0.0) for k in usual_keys) / len(usual_keys)) if usual_keys else 0.0
            if amount or avg3:
                categories.append({
                    "id": cid,
                    "name": cat_names.get(cid, "Uncategorized"),
                    "amount": round(amount, 2),
                    "prev": round(prev, 2),
                    "avg3": round(avg3, 2),
                })
        categories.sort(key=lambda c: c["amount"], reverse=True)

        def brief(e):
            return {
                "id": e["id"],
                "date": e["date"].isoformat(),
                "amount": e["amount"],
                "paid": e["paid"],
                "category_id": e["category_id"],
                "category_name": e["category_name"],
                "subcategory_name": e["subcategory_name"],
                "account_name": e["account_name"],
            }

        unpaid_sorted = sorted(unpaid, key=lambda e: (e["date"], -e["amount"]))
        recent = sorted(
            [e for e in month_expenses if e["paid"]],
            key=lambda e: (e["date"], e["id"]),
            reverse=True,
        )[:6]

        # ---- 12-month cash flow (oldest first, current month last)
        series = []
        for back in range(11, -1, -1):
            yy, mm = _shift_month(year, month, -back)
            key = _month_key(yy, mm)
            inc, exp = income_by_month.get(key, 0.0), paid_by_month.get(key, 0.0)
            series.append({
                "year": yy, "month": mm,
                "income": round(inc, 2), "expenses": round(exp, 2), "net": round(inc - exp, 2),
            })

        # ---- recurring plan
        income_templates = (
            self.db.query(IncomeTemplate.current_amount)
            .filter(IncomeTemplate.user_id == user_id, IncomeTemplate.is_active == True)  # noqa: E712
            .all()
        )
        expense_templates = (
            self.db.query(ExpenseTemplate.amount)
            .filter(ExpenseTemplate.user_id == user_id, ExpenseTemplate.is_active == True)  # noqa: E712
            .all()
        )
        recurring_income = sum(float(t.current_amount or 0) for t in income_templates)
        recurring_expenses = sum(float(t.amount or 0) for t in expense_templates)

        # ---- wealth
        wealth_summary = SavingsService.get_portfolio_summary(self.db, user_id)
        wealth_history = self.savings_history(user_id, months=24, today=today)
        try:
            wealth_portfolios = SavingsService.get_home_portfolios(self.db, user_id)
            shown = wealth_portfolios["investments"] + ([wealth_portfolios["savings"]] if wealth_portfolios["savings"] else [])
            histories = self.account_histories([c["id"] for c in shown], months=12, today=today)
            for c in shown:
                c["history"] = histories.get(c["id"], [])
        except Exception:
            # The totals above are what the home screen cannot do without; the single portfolios are extra.
            self.db.rollback()
            wealth_portfolios = None

        # ---- health guide (last 3 complete months)
        full = [s for s in series[:-1] if s["income"] > 0 or s["expenses"] > 0][-3:]
        avg_income = (sum(s["income"] for s in full) / len(full)) if full else 0.0
        avg_expenses = (sum(s["expenses"] for s in full) / len(full)) if full else 0.0
        savings_rate = ((avg_income - avg_expenses) / avg_income) if avg_income > 0 else None
        fixed_ratio = (recurring_expenses / recurring_income) if recurring_income > 0 else None
        buffer_months = (wealth_summary["total_buffer"] / avg_expenses) if avg_expenses > 0 else None

        def scale(value, zero_at, full_at, points):
            if value is None:
                return 0.0
            ratio = (value - zero_at) / (full_at - zero_at)
            return round(max(0.0, min(1.0, ratio)) * points, 1)

        parts = [
            {
                "key": "savings_rate", "label": "Savings rate", "max": 40,
                "points": scale(savings_rate, 0.0, 0.20, 40),
                "value": None if savings_rate is None else round(savings_rate * 100, 1), "unit": "%",
                "hint": "Share of income left after spending, last 3 full months. 20% or more scores full.",
            },
            {
                "key": "fixed_costs", "label": "Fixed costs", "max": 20,
                "points": scale(fixed_ratio, 0.80, 0.50, 20) if fixed_ratio is not None else 0.0,
                "value": None if fixed_ratio is None else round(fixed_ratio * 100, 1), "unit": "%",
                "hint": "Recurring expenses as a share of recurring income. 50% or less scores full.",
            },
            {
                "key": "buffer", "label": "Cash buffer", "max": 25,
                "points": scale(buffer_months, 0.0, 6.0, 25),
                "value": None if buffer_months is None else round(buffer_months, 1), "unit": "months",
                "hint": "How many months of usual spending your cash buffer covers. 6 months scores full.",
            },
            {
                "key": "investing", "label": "Investing", "max": 15,
                "points": (10.0 if wealth_summary["investment_value"] > 0 else 0.0)
                + (5.0 if wealth_summary["investment_value"] > 0 and wealth_summary["total_profit_loss"] >= 0 else 0.0),
                "value": round(wealth_summary["profit_loss_percentage"], 1) if wealth_summary["total_invested"] > 0 else None,
                "unit": "%",
                "hint": "Having investments scores 10, and a non-negative total return adds 5.",
            },
        ]
        health = {
            "score": round(sum(p["points"] for p in parts)),
            "savings_rate": None if savings_rate is None else round(savings_rate * 100, 1),
            "fixed_cost_ratio": None if fixed_ratio is None else round(fixed_ratio * 100, 1),
            "buffer_months": None if buffer_months is None else round(buffer_months, 1),
            "avg_income": round(avg_income, 2),
            "avg_expenses": round(avg_expenses, 2),
            "parts": parts,
        }

        month_block = {
            "year": year,
            "month": month,
            "day": today.day,
            "days_in_month": days_in_month,
            "income": round(income, 2),
            "spent": round(spent, 2),
            "planned": round(planned, 2),
            "unpaid_count": len(unpaid),
            "net": round(income - spent, 2),
            "prev_spent": round(prev_spent, 2),
            "avg3_spent": round(avg3_spent, 2),
            "projected_spend": None if projected is None else round(projected, 2),
            "cumulative": this_cumulative,
            "prev_cumulative": prev_cumulative,
            "categories": categories,
            "unpaid": [brief(e) for e in unpaid_sorted[:12]],
            "recent": [brief(e) for e in recent],
            "expense_count": len(month_expenses),
        }

        return {
            "today": today.isoformat(),
            "month": month_block,
            "series": series,
            "recurring": {
                "income_total": round(recurring_income, 2),
                "income_count": len(income_templates),
                "expense_total": round(recurring_expenses, 2),
                "expense_count": len(expense_templates),
            },
            "wealth": {"summary": wealth_summary, "history": wealth_history, "portfolios": wealth_portfolios},
            "goals": {
                "monthly_income_goal": user.monthly_income_goal,
                "monthly_savings_goal": user.monthly_savings_goal,
            },
            "health": health,
            "insights": self._insights(month_block, series, health, wealth_summary, user),
        }

    # ------------------------------------------------------------------ insights

    def _insights(self, m, series, health, wealth, user) -> List[Dict[str, Any]]:
        """Short, plain observations. Amounts are sent as numbers so each client formats them.

        Each item: kind (stable id), tone (good | warn | bad | info), title, detail, and
        optional `amount` / `goal` / `percent` the client substitutes into {amount} / {goal} /
        {percent} with its own currency formatting.
        """
        out: List[Dict[str, Any]] = []

        # Pace against last month at the same day
        if m["prev_cumulative"] and m["cumulative"]:
            idx = min(m["day"], len(m["prev_cumulative"])) - 1
            last_at_same_day = m["prev_cumulative"][idx]
            if last_at_same_day > 0:
                diff = m["cumulative"][-1] - last_at_same_day
                pct = diff / last_at_same_day * 100
                if abs(pct) >= 5:
                    out.append({
                        "kind": "pace",
                        "tone": "warn" if diff > 0 else "good",
                        "title": "Spending faster than last month" if diff > 0 else "Spending slower than last month",
                        "detail": "{amount} " + ("more" if diff > 0 else "less") + " than at this point last month ({percent}).",
                        "amount": round(abs(diff), 2),
                        "percent": round(abs(pct), 1),
                    })

        # Categories already above their usual month
        over = [
            c for c in m["categories"]
            if c["avg3"] > 0 and c["amount"] > c["avg3"] * 1.15 and (c["amount"] - c["avg3"]) >= 0.01 * max(m["avg3_spent"], 1)
        ]
        over.sort(key=lambda c: c["amount"] - c["avg3"], reverse=True)
        for c in over[:2]:
            out.append({
                "kind": f"category_over:{c['id']}",
                "tone": "warn",
                "title": f"{c['name']} is above its usual level",
                "detail": "{amount} over your 3-month average for this category ({percent}).",
                "amount": round(c["amount"] - c["avg3"], 2),
                "percent": round((c["amount"] - c["avg3"]) / c["avg3"] * 100, 1),
                "category_id": c["id"],
            })

        if m["unpaid_count"]:
            out.append({
                "kind": "unpaid",
                "tone": "info",
                "title": f"{m['unpaid_count']} planned expense{'s' if m['unpaid_count'] != 1 else ''} not marked as paid",
                "detail": "{amount} still to go out this month.",
                "amount": m["planned"],
            })

        if m["projected_spend"] and m["income"] > 0:
            left = m["income"] - m["projected_spend"]
            out.append({
                "kind": "projection",
                "tone": "good" if left >= 0 else "bad",
                "title": "On track to finish the month in the green" if left >= 0 else "On track to spend more than you earn",
                "detail": ("About {amount} left at month end if spending follows your usual pattern."
                           if left >= 0 else
                           "About {amount} short at month end if spending follows your usual pattern."),
                "amount": round(abs(left), 2),
            })

        goal = user.monthly_savings_goal
        last_full = series[-2] if len(series) >= 2 else None
        if goal and last_full and last_full["income"] > 0:
            saved = last_full["net"]
            out.append({
                "kind": "savings_goal",
                "tone": "good" if saved >= goal else "warn",
                "title": "Savings goal met last month" if saved >= goal else "Below your savings goal last month",
                "detail": "You kept {amount} of last month's income; the goal is {goal}.",
                "amount": round(saved, 2),
                "goal": round(goal, 2),
            })

        if health["buffer_months"] is not None and health["buffer_months"] < 3 and wealth["account_count"] > 0:
            out.append({
                "kind": "buffer",
                "tone": "warn",
                "title": "Cash buffer covers under 3 months",
                "detail": f"Your buffer covers about {health['buffer_months']} months of usual spending.",
            })

        if wealth["total_invested"] > 0:
            out.append({
                "kind": "returns",
                "tone": "good" if wealth["total_profit_loss"] >= 0 else "bad",
                "title": "Investments are up" if wealth["total_profit_loss"] >= 0 else "Investments are down",
                "detail": "{amount} " + ("gain" if wealth["total_profit_loss"] >= 0 else "loss") + " on invested capital ({percent}).",
                "amount": round(abs(wealth["total_profit_loss"]), 2),
                "percent": round(abs(wealth["profit_loss_percentage"]), 1),
            })

        return out[:6]

    # --------------------------------------------------------- month comparison

    def month_comparison(self, user_id: int, year: int, month: int) -> Dict[str, Any]:
        """Paid totals for the three months before (year, month), overall and per category."""
        first_y, first_m = _shift_month(year, month, -3)
        last_y, last_m = _shift_month(year, month, -1)
        rows = self._expense_rows(
            user_id, date(first_y, first_m, 1), date(last_y, last_m, monthrange(last_y, last_m)[1])
        )
        totals: Dict[str, float] = defaultdict(float)
        cats: Dict[str, Dict[Any, float]] = defaultdict(lambda: defaultdict(float))
        for e in rows:
            if not e["paid"]:
                continue
            key = _month_key(e["date"].year, e["date"].month)
            totals[key] += e["amount"]
            cats[key][e["category_id"]] += e["amount"]
        prev_key = _month_key(last_y, last_m)
        keys = [k for k in (_month_key(*_shift_month(year, month, -i)) for i in (1, 2, 3)) if totals.get(k, 0) > 0]
        by_category = {}
        for cid in {c for k in cats for c in cats[k]}:
            by_category[str(cid)] = {
                "prev": round(cats[prev_key].get(cid, 0.0), 2),
                "avg3": round(sum(cats[k].get(cid, 0.0) for k in keys) / len(keys), 2) if keys else 0.0,
            }
        return {
            "prev_total": round(totals.get(prev_key, 0.0), 2),
            "avg3_total": round(sum(totals[k] for k in keys) / len(keys), 2) if keys else 0.0,
            "months_used": len(keys),
            "by_category": by_category,
        }
