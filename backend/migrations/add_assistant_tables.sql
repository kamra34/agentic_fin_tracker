-- Migration: tables for the Claude assistant
-- Description: three new tables, nothing existing is changed.
--   assistant_settings  - which Claude model and effort each role of the assistant uses.
--   chat_conversations  - one row per conversation, per user.
--   chat_messages       - the turns, with what the assistant did to answer (steps, charts, token use).
-- The server creates these by itself at start-up if they are missing (see main.py), so
-- running this file by hand is optional. Safe to re-run.

CREATE TABLE IF NOT EXISTS assistant_settings (
    key         VARCHAR(64) PRIMARY KEY,
    value       JSON NOT NULL,
    updated_at  TIMESTAMP DEFAULT (now() AT TIME ZONE 'utc')
);

CREATE TABLE IF NOT EXISTS chat_conversations (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    title       VARCHAR(200) NOT NULL DEFAULT 'New chat',
    created_at  TIMESTAMP DEFAULT (now() AT TIME ZONE 'utc'),
    updated_at  TIMESTAMP DEFAULT (now() AT TIME ZONE 'utc')
);
CREATE INDEX IF NOT EXISTS ix_chat_conversations_user_id    ON chat_conversations (user_id);
CREATE INDEX IF NOT EXISTS ix_chat_conversations_updated_at ON chat_conversations (updated_at);

CREATE TABLE IF NOT EXISTS chat_messages (
    id               SERIAL PRIMARY KEY,
    conversation_id  INTEGER NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    role             VARCHAR(16) NOT NULL,
    content          TEXT NOT NULL DEFAULT '',
    meta             JSON,
    created_at       TIMESTAMP DEFAULT (now() AT TIME ZONE 'utc')
);
CREATE INDEX IF NOT EXISTS ix_chat_messages_conversation_id ON chat_messages (conversation_id);
