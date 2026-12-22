-- Migration: home_portfolios
-- Which savings and investment accounts a user chose to see by themselves on the home screen
-- (at most three investments and one savings account; the service enforces the limits).
--
-- The backend creates this table by itself at startup if it is missing (main.py), so this
-- file only needs running by hand on a database the app user cannot create tables in.

CREATE TABLE IF NOT EXISTS home_portfolios (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    savings_account_id INTEGER NOT NULL REFERENCES savings_accounts(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT NOW(),
    CONSTRAINT uq_home_portfolio UNIQUE (user_id, savings_account_id)
);
CREATE INDEX IF NOT EXISTS ix_home_portfolios_user_id ON home_portfolios (user_id);
