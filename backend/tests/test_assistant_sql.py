"""
The guard around the data analyst's SQL. Run from backend/ with:  python -m pytest tests -q

The checks on the query text need no database. The last test runs real queries and is
skipped when DATABASE_URL does not point at a reachable database.
"""
import pytest

from app.assistant.sql import SqlRejected, check_sql

ALLOWED = [
    "SELECT category, SUM(amount) AS total FROM expenses WHERE paid AND month = '2026-11' GROUP BY 1 ORDER BY 2 DESC",
    "select * from expenses where name ilike '%netflix%' order by date desc limit 20;",
    "WITH m AS (SELECT month, SUM(amount) t FROM expenses WHERE paid GROUP BY month) SELECT month, t, t - LAG(t) OVER (ORDER BY month) FROM m",
    "SELECT to_char(date, 'Mon YYYY') AS label, ROUND(AVG(amount), 2) FROM expenses GROUP BY 1",
    "SELECT date_trunc('month', date)::date AS m, COUNT(*) FROM expenses GROUP BY 1",
    "SELECT g::date FROM generate_series(DATE '2026-01-01', DATE '2026-12-01', INTERVAL '1 month') g",
    "SELECT e.category, i.total FROM expenses e CROSS JOIN (SELECT SUM(amount) total FROM incomes) i LIMIT 5",
    "SELECT name, current_value, profit_loss FROM savings_accounts WHERE is_investment UNION ALL SELECT 'x', 0, 0",
    "SELECT COUNT(*) FILTER (WHERE NOT paid) AS unpaid, percentile_cont(0.5) WITHIN GROUP (ORDER BY amount) FROM expenses",
    "SELECT 'a; b -- not a comment' AS text, amount FROM expenses",
    "SELECT EXTRACT(DOW FROM date) AS weekday, SUM(amount) FROM expenses GROUP BY 1",
    "SELECT * FROM profile",
]

REFUSED = [
    "",
    "DELETE FROM expenses",
    "UPDATE expenses SET amount = 0",
    "INSERT INTO expenses (amount) VALUES (1)",
    "DROP TABLE expenses",
    "SELECT * FROM users",
    "SELECT * FROM public.expenses",
    "SELECT * FROM pg_catalog.pg_user",
    "SELECT * FROM information_schema.tables",
    "SELECT * FROM login_events",
    "SELECT * FROM expenses; DROP TABLE expenses",
    "SELECT * INTO copy_of FROM expenses",
    "SELECT * FROM expenses FOR UPDATE",
    "SELECT pg_read_file('/etc/passwd')",
    "SELECT pg_sleep(60)",
    "SELECT set_config('statement_timeout', '0', false)",
    "SELECT current_setting('server_version')",
    "SELECT query_to_xml('select * from users', true, true, '')",
    "SELECT * FROM dblink('host=x', 'select 1') AS t(a int)",
    "SELECT lo_import('/etc/passwd')",
    "SELECT nextval('expenses_id_seq')",
    "COPY expenses TO '/tmp/x'",
    "SELECT * FROM expenses e JOIN users u ON u.id = 1",
    "WITH x AS (SELECT hashed_password FROM users) SELECT * FROM x",
    "SELECT (SELECT email FROM users LIMIT 1) FROM expenses",
    "SET statement_timeout = 0",
    "EXPLAIN ANALYZE SELECT * FROM expenses",
    "SELECT some_unknown_function(amount) FROM expenses",
]


@pytest.mark.parametrize("sql", ALLOWED)
def test_reporting_queries_pass(sql):
    assert check_sql(sql)


@pytest.mark.parametrize("sql", REFUSED)
def test_everything_else_is_refused(sql):
    with pytest.raises(SqlRejected):
        check_sql(sql)


def test_queries_see_one_user_only_and_cannot_write():
    from sqlalchemy import text

    from app.assistant.sql import run_user_sql
    from app.core.database import engine

    try:
        with engine.connect() as conn:
            users = [r[0] for r in conn.execute(text("SELECT id FROM users ORDER BY id"))]
            counts = dict(conn.execute(text("SELECT user_id, COUNT(*) FROM expenses GROUP BY user_id")).all())
    except Exception:
        pytest.skip("no database to run against")
    if not users:
        pytest.skip("the database has no users")

    for uid in users:
        seen = run_user_sql(uid, "SELECT COUNT(*) FROM expenses").rows[0][0]
        assert seen == counts.get(uid, 0)

    uid = users[0]
    assert run_user_sql(uid, "SELECT name FROM expenses WHERE name LIKE '%a%' LIMIT 3").columns == ["name"]
    assert run_user_sql(uid, "SELECT to_char(date, 'HH24:MI') FROM expenses LIMIT 1").columns
    with pytest.raises(SqlRejected):
        run_user_sql(uid, "SELECT no_such_column FROM expenses")
    # the views are gone again afterwards, and nothing lingers on the pooled connection
    with engine.connect() as conn:
        assert conn.execute(text("SELECT COUNT(*) FROM pg_views WHERE schemaname LIKE 'pg_temp%'")).scalar() == 0
