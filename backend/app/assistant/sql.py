"""
Read-only SQL for the data analyst, limited to one user's data.

The analyst (a Claude model) writes its own SQL. Three things keep that safe:

1. It never sees the real tables. Each query runs inside a transaction that first
   creates temporary views holding only the signed-in user's rows, with friendly
   column names (category names instead of ids, and so on).
2. The query is parsed before it runs: one SELECT statement, only those views, no
   schema-qualified names, and no functions outside a short allowlist.
3. The transaction is switched to READ ONLY, has a statement timeout, and is always
   rolled back, which also drops the views.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Dict, List

import sqlglot
from sqlglot import exp

from app.core.database import engine

MAX_ROWS = 200
STATEMENT_TIMEOUT_MS = 8000


class SqlRejected(Exception):
    """The query broke a rule. The message is written for the model, so it can fix the query."""


# ---------------------------------------------------------------------------- views

def _views(uid: int) -> Dict[str, str]:
    uid = int(uid)
    return {
        "expenses": f"""
            SELECT e.id,
                   e.date,
                   to_char(e.date, 'YYYY-MM') AS month,
                   EXTRACT(YEAR FROM e.date)::int AS year,
                   ROUND(COALESCE(e.amount, 0)::numeric, 2) AS amount,
                   COALESCE(c.name, e.category, 'Uncategorized') AS category,
                   COALESCE(s.name, e.subcategory) AS subcategory,
                   COALESCE(s.name, e.subcategory) AS name,
                   a.name AS account,
                   a.owner_name AS account_owner,
                   (e.status IS TRUE) AS paid
            FROM public.expenses e
            LEFT JOIN public.categories c ON c.id = e.category_id
            LEFT JOIN public.subcategories s ON s.id = e.subcategory_id
            LEFT JOIN public.accounts a ON a.id = e.account_id
            WHERE e.user_id = {uid}""",
        "recurring_expenses": f"""
            SELECT t.id,
                   t.name,
                   ROUND(t.amount::numeric, 2) AS amount,
                   c.name AS category,
                   s.name AS subcategory,
                   a.name AS account,
                   a.owner_name AS account_owner,
                   COALESCE(t.is_active, TRUE) AS is_active
            FROM public.expense_templates t
            LEFT JOIN public.categories c ON c.id = t.category_id
            LEFT JOIN public.subcategories s ON s.id = t.subcategory_id
            LEFT JOIN public.accounts a ON a.id = t.account_id
            WHERE t.user_id = {uid}""",
        "income_sources": f"""
            SELECT t.id,
                   t.source_name AS name,
                   ROUND(t.current_amount::numeric, 2) AS monthly_amount,
                   a.name AS account,
                   a.owner_name AS account_owner,
                   COALESCE(t.is_active, TRUE) AS is_active
            FROM public.income_templates t
            LEFT JOIN public.accounts a ON a.id = t.account_id
            WHERE t.user_id = {uid}""",
        "incomes": f"""
            SELECT i.id,
                   i.month,
                   to_date(i.month || '-01', 'YYYY-MM-DD') AS month_start,
                   left(i.month, 4)::int AS year,
                   i.source_name AS source,
                   ROUND(i.amount::numeric, 2) AS amount,
                   COALESCE(i.is_one_time, FALSE) AS is_one_time,
                   i.description,
                   a.name AS account,
                   a.owner_name AS account_owner
            FROM public.monthly_incomes i
            LEFT JOIN public.accounts a ON a.id = i.account_id
            WHERE i.user_id = {uid}""",
        "categories": f"""
            SELECT c.id, c.name, c.category_type AS type, COALESCE(c.is_active, TRUE) AS is_active
            FROM public.categories c
            WHERE c.user_id = {uid}""",
        "subcategories": f"""
            SELECT s.id, s.name, c.name AS category, COALESCE(s.is_active, TRUE) AS is_active
            FROM public.subcategories s
            JOIN public.categories c ON c.id = s.category_id
            WHERE c.user_id = {uid}""",
        "accounts": f"""
            SELECT a.id, a.name, a.owner_name, f.name AS funded_by
            FROM public.accounts a
            LEFT JOIN public.accounts f ON f.id = a.funded_by_account_id AND f.user_id = {uid}
            WHERE a.user_id = {uid}""",
        "savings_accounts": f"""
            SELECT sa.id,
                   sa.name,
                   sa.account_type,
                   (COALESCE(sa.is_investment, 1) = 1) AS is_investment,
                   (COALESCE(sa.is_active, 1) = 1) AS is_active,
                   sa.description,
                   ROUND(COALESCE(t.deposits, 0)::numeric, 2) AS deposits,
                   ROUND(COALESCE(t.withdrawals, 0)::numeric, 2) AS withdrawals,
                   ROUND((COALESCE(t.deposits, 0) - COALESCE(t.withdrawals, 0))::numeric, 2) AS net_invested,
                   ROUND(COALESCE(v.amount, 0)::numeric, 2) AS current_value,
                   ROUND((COALESCE(v.amount, 0) - (COALESCE(t.deposits, 0) - COALESCE(t.withdrawals, 0)))::numeric, 2) AS profit_loss,
                   v.transaction_date::date AS value_date
            FROM public.savings_accounts sa
            LEFT JOIN (
                SELECT account_id,
                       SUM(amount) FILTER (WHERE transaction_type = 'deposit') AS deposits,
                       SUM(amount) FILTER (WHERE transaction_type = 'withdrawal') AS withdrawals
                FROM public.savings_transactions
                GROUP BY account_id
            ) t ON t.account_id = sa.id
            LEFT JOIN LATERAL (
                SELECT st.amount, st.transaction_date
                FROM public.savings_transactions st
                WHERE st.account_id = sa.id AND st.transaction_type = 'value_update'
                ORDER BY st.transaction_date DESC
                LIMIT 1
            ) v ON TRUE
            WHERE sa.user_id = {uid}""",
        "savings_transactions": f"""
            SELECT st.id,
                   sa.name AS account,
                   sa.account_type,
                   (COALESCE(sa.is_investment, 1) = 1) AS is_investment,
                   st.transaction_type AS type,
                   ROUND(st.amount::numeric, 2) AS amount,
                   st.transaction_date::date AS date,
                   to_char(st.transaction_date, 'YYYY-MM') AS month,
                   st.notes
            FROM public.savings_transactions st
            JOIN public.savings_accounts sa ON sa.id = st.account_id
            WHERE sa.user_id = {uid}""",
        "profile": f"""
            SELECT u.full_name, u.currency, u.timezone, u.household_members, u.num_vehicles,
                   u.housing_type, u.house_size_sqm, u.monthly_income_goal, u.monthly_savings_goal
            FROM public.users u
            WHERE u.id = {uid}""",
    }


VIEW_NAMES = frozenset(_views(0).keys())

# What the analyst is told about the views. Kept next to their definitions so the two stay in step.
SCHEMA_DOC = """\
expenses — one row per expense, planned or paid
  id int · date date · month text 'YYYY-MM' · year int · amount numeric
  category text · subcategory text · name text (same as subcategory: the app shows it as the expense's name, e.g. 'Mortgage')
  account text (the account it is paid from) · account_owner text
  paid boolean — TRUE once it is marked paid; FALSE means planned / still to pay

recurring_expenses — the recurring bills the user has set up (the monthly plan, not history)
  id int · name text · amount numeric (per month) · category text · subcategory text
  account text · account_owner text · is_active boolean

income_sources — the recurring incomes the user has set up (the monthly plan, not history)
  id int · name text · monthly_amount numeric · account text · account_owner text · is_active boolean

incomes — income actually recorded for a month
  id int · month text 'YYYY-MM' · month_start date · year int · source text · amount numeric
  is_one_time boolean (a bonus or other one-off) · description text · account text · account_owner text

categories — id int · name text · type text ('expense' or 'income') · is_active boolean
subcategories — id int · name text · category text · is_active boolean
accounts — the accounts money is paid from or into: id int · name text · owner_name text · funded_by text

savings_accounts — savings and investment accounts, with their totals worked out
  id int · name text · account_type text · is_investment boolean (FALSE = a cash buffer) · is_active boolean
  description text · deposits numeric · withdrawals numeric · net_invested numeric (deposits − withdrawals)
  current_value numeric (the latest value the user entered) · profit_loss numeric (current_value − net_invested)
  value_date date (when that value was entered)

savings_transactions — every entry on a savings account
  id int · account text · account_type text · is_investment boolean
  type text: 'deposit', 'withdrawal', or 'value_update' (a value_update's amount is the account's whole value on that date, not a change)
  amount numeric · date date · month text 'YYYY-MM' · notes text

profile — one row: full_name · currency · timezone · household_members · num_vehicles · housing_type
  house_size_sqm · monthly_income_goal · monthly_savings_goal
"""


# ------------------------------------------------------------------------ validation

# Functions sqlglot has no class for, that are still safe to call. Anything else it does not know is refused.
_SAFE_FUNCTIONS = frozenset({
    "to_char", "to_date", "to_number", "to_timestamp", "date_part", "date_trunc", "make_date", "age", "justify_days",
    "justify_interval", "extract", "now", "clock_timestamp", "statement_timestamp", "transaction_timestamp",
    "generate_series", "round", "trunc", "ceil", "ceiling", "floor", "abs", "sign", "mod", "power", "sqrt", "ln",
    "exp", "log", "div", "width_bucket", "greatest", "least", "coalesce", "nullif", "lower", "upper", "initcap",
    "trim", "btrim", "ltrim", "rtrim", "length", "char_length", "left", "right", "substr", "substring", "replace",
    "translate", "position", "strpos", "split_part", "concat", "concat_ws", "format", "lpad", "rpad", "repeat",
    "reverse", "starts_with", "regexp_replace", "regexp_match", "regexp_matches", "similarity", "string_agg",
    "array_agg", "array_length", "array_to_string", "unnest", "cardinality", "count", "sum", "avg", "min", "max",
    "stddev", "stddev_pop", "stddev_samp", "variance", "var_pop", "var_samp", "median", "percentile_cont",
    "percentile_disc", "mode", "bool_and", "bool_or", "every", "corr", "regr_slope", "regr_intercept",
    "row_number", "rank", "dense_rank", "percent_rank", "cume_dist", "ntile", "lag", "lead", "first_value",
    "last_value", "nth_value", "json_build_object", "jsonb_build_object", "json_agg", "jsonb_agg", "num_nulls",
    "num_nonnulls", "isfinite", "date", "timezone", "to_json", "random",
})

_FORBIDDEN_NODES = tuple(
    getattr(exp, name)
    for name in (
        "Insert", "Update", "Delete", "Merge", "Create", "Drop", "Alter", "AlterTable", "TruncateTable", "Command",
        "Into", "Lock", "Copy", "Set", "Transaction", "Commit", "Rollback", "Grant", "Use", "Pragma", "Analyze",
        "LoadData", "Describe", "Show", "Kill", "Export", "Attach", "Detach", "Refresh", "Cache", "Uncache",
    )
    if hasattr(exp, name)
)

# A second, cruder net under the parser: names that have no business in a reporting query.
_FORBIDDEN_TEXT = re.compile(
    r"\b(pg_[a-z_]+|information_schema|dblink\w*|lo_[a-z_]+|set_config|current_setting|query_to_xml\w*|"
    r"table_to_xml\w*|database_to_xml\w*|schema_to_xml\w*|cursor_to_xml\w*|nextval|setval|currval|txid_\w+|"
    r"copy|vacuum|listen|notify|prepare|execute|deallocate|do)\b\s*(\(|\.|\$)",
    re.IGNORECASE,
)


def check_sql(sql: str) -> str:
    """Return the query ready to run, or raise SqlRejected saying what to change."""
    if not isinstance(sql, str) or not sql.strip():
        raise SqlRejected("The query is empty.")
    sql = sql.strip().rstrip(";").strip()
    if len(sql) > 8000:
        raise SqlRejected("The query is too long. Split the question into smaller queries.")
    if ";" in _strip_literals(sql):
        raise SqlRejected("Send one statement at a time, without a semicolon inside it.")
    if _FORBIDDEN_TEXT.search(_strip_literals(sql)):
        raise SqlRejected("That query uses a system function or catalog, which is not available. Query only the listed tables.")

    try:
        statements = [s for s in sqlglot.parse(sql, read="postgres") if s is not None]
    except Exception as err:  # sqlglot raises several unrelated error types
        raise SqlRejected(f"The query could not be parsed as PostgreSQL: {str(err).splitlines()[0][:200]}") from None
    if len(statements) != 1:
        raise SqlRejected("Send exactly one SELECT statement.")
    root = statements[0]
    if not isinstance(root, exp.Query):
        raise SqlRejected("Only SELECT queries (optionally starting with WITH) can be run.")
    for node in root.walk():
        if isinstance(node, _FORBIDDEN_NODES):
            raise SqlRejected("Only plain SELECT queries can be run: no writes, no SELECT INTO, no locking clauses.")

    cte_names = {cte.alias_or_name.lower() for cte in root.find_all(exp.CTE)}
    for table in root.find_all(exp.Table):
        if isinstance(table.this, exp.Func):
            continue  # a set-returning function in FROM, checked with the other functions below
        if table.args.get("db") or table.args.get("catalog"):
            raise SqlRejected("Use the table names on their own, without a schema in front.")
        name = (table.name or "").lower()
        if name not in VIEW_NAMES and name not in cte_names:
            raise SqlRejected(
                f"There is no table called '{table.name}'. The tables are: {', '.join(sorted(VIEW_NAMES))}."
            )
    for func in root.find_all(exp.Anonymous):
        name = (func.name or "").lower()
        if name not in _SAFE_FUNCTIONS:
            raise SqlRejected(f"The function {name}() is not available here. Use standard SQL functions.")
    return sql


def _strip_literals(sql: str) -> str:
    """The query without its quoted strings and comments, for the text checks."""
    sql = re.sub(r"'(?:[^']|'')*'", "''", sql)
    sql = re.sub(r"--[^\n]*", " ", sql)
    return re.sub(r"/\*.*?\*/", " ", sql, flags=re.DOTALL)


# ------------------------------------------------------------------------- execution

@dataclass
class QueryResult:
    columns: List[str]
    rows: List[List[Any]]
    truncated: bool

    def as_text(self, max_chars: int = 16000) -> str:
        """A compact table for the model to read."""
        if not self.rows:
            return "The query ran and returned no rows."
        lines = [" | ".join(self.columns)]
        for row in self.rows:
            lines.append(" | ".join("" if v is None else str(v) for v in row))
        text = "\n".join(lines)
        note = f"\n({len(self.rows)} row{'s' if len(self.rows) != 1 else ''}"
        note += f"; only the first {MAX_ROWS} are shown, so aggregate or filter for the rest)" if self.truncated else ")"
        if len(text) > max_chars:
            text = text[:max_chars].rsplit("\n", 1)[0]
            note = "\n(output cut short because it was long: select fewer columns or aggregate)"
        return text + note


def _plain(value: Any) -> Any:
    if isinstance(value, Decimal):
        number = float(value)
        return int(number) if number.is_integer() else number
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, (int, float, str, bool)) or value is None:
        return value
    return str(value)


def run_user_sql(user_id: int, sql: str) -> QueryResult:
    """Check and run one query against the user's own views. Raises SqlRejected for a broken rule or a database error."""
    sql = check_sql(sql)
    raw = engine.raw_connection()
    dbapi = raw.driver_connection
    was_autocommit = bool(getattr(dbapi, "autocommit", False))
    try:
        if was_autocommit:
            dbapi.autocommit = False
        cur = raw.cursor()
        try:
            cur.execute(f"SET LOCAL statement_timeout = {int(STATEMENT_TIMEOUT_MS)}")
            for name, body in _views(user_id).items():
                cur.execute(f"CREATE TEMP VIEW {name} AS {body}")
            cur.execute("SET TRANSACTION READ ONLY")
            try:
                cur.execute(sql)  # no parameters: psycopg2 then leaves '%' in the query alone
                columns = [d[0] for d in (cur.description or [])]
                fetched = cur.fetchmany(MAX_ROWS + 1) if cur.description else []
            except Exception as err:
                message = str(err).strip().splitlines()[0] if str(err).strip() else err.__class__.__name__
                hint = getattr(getattr(err, "diag", None), "message_hint", None)
                raise SqlRejected(f"PostgreSQL error: {message}" + (f" Hint: {hint}" if hint else "")) from None
            return QueryResult(
                columns=columns,
                rows=[[_plain(v) for v in row] for row in fetched[:MAX_ROWS]],
                truncated=len(fetched) > MAX_ROWS,
            )
        finally:
            cur.close()
    finally:
        try:
            raw.rollback()  # also drops the temporary views
            if was_autocommit:
                dbapi.autocommit = True
        finally:
            raw.close()
