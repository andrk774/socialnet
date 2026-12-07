ALTER TABLE security_events ADD COLUMN cleared_at timestamptz;
ALTER TABLE security_alerts ADD COLUMN cleared_at timestamptz;
