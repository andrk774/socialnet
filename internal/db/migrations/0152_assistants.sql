-- Opt in separately for each conversation. A renewed grant never reopens history.
ALTER TABLE conversation_state ADD COLUMN ai_translate_since TIMESTAMPTZ;
