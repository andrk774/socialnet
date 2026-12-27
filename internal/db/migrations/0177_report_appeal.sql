-- Private correspondence remains separate from moderation_log and public objects.
ALTER TABLE reports
 ADD COLUMN decision_text text NOT NULL DEFAULT '',
 ADD COLUMN appeal text NOT NULL DEFAULT '',
 ADD COLUMN appeal_at timestamptz,
 ADD COLUMN appeal_state text NOT NULL DEFAULT '' CHECK (appeal_state IN ('','pending','upheld','reopened')),
 ADD COLUMN appeal_reply text NOT NULL DEFAULT '',
 ADD COLUMN appeal_reviewer bigint REFERENCES users(id) ON DELETE SET NULL,
 ADD COLUMN appeal_reviewed_at timestamptz;
CREATE INDEX reports_mine_recent ON reports(reporter_id,id DESC);
CREATE INDEX reports_appeals ON reports(id) WHERE appeal_state='pending';
