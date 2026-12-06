-- Clearing the admin view must not alter the append-only audit chain.
ALTER TABLE users ADD COLUMN audit_log_cleared_before bigint NOT NULL DEFAULT 0;
