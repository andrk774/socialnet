CREATE TABLE staff_access (
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 permissions text[] NOT NULL DEFAULT '{}',
 revision bigint NOT NULL DEFAULT 1,
 updated_by bigint REFERENCES users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
-- One-time preservation of existing local access. Future Mango ID claims do
-- not create grants. Private-content permissions are intentionally absent.
INSERT INTO staff_access(user_id,permissions)
SELECT id, CASE WHEN mango_effective_role(id::text,role,'admin','user')='admin' THEN
 ARRAY['reports.read','reports.resolve','content.restrict','content.delete','users.ban','notices.manage','verification.manage','users.read','users.manage','access.manage','audit.read','security.read','security.manage','support.read','support.reply','support.internal','support.assign','ads.read','ads.manage','finance.manage','analytics.read','system.read','system.manage','releases.manage','localization.edit','localization.publish','moderation.batch']
 ELSE ARRAY['reports.read','reports.resolve','content.restrict','users.ban','notices.manage','security.read','security.manage','ads.read','ads.manage','audit.read'] END
FROM users WHERE system_identity IS NULL AND mango_effective_role(id::text,role,'admin','user') IN ('admin','moderator');

ALTER TABLE support_tickets DROP CONSTRAINT support_tickets_status_check;
ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_status_check CHECK(status IN ('open','triaged','in_progress','waiting','resolved','closed'));
ALTER TABLE support_tickets ADD COLUMN kind text NOT NULL DEFAULT 'support' CHECK(kind IN ('support','bug','appeal'));
ALTER TABLE support_tickets ADD COLUMN priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','critical'));
ALTER TABLE support_tickets ADD COLUMN assignee_id bigint REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE support_replies ADD COLUMN internal boolean NOT NULL DEFAULT false;
ALTER TABLE notifications ADD COLUMN ticket_id bigint REFERENCES support_tickets(id) ON DELETE CASCADE;

CREATE TABLE staff_access_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 subject_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope text NOT NULL CHECK(scope IN ('messages','photos')),
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 10 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
 revoked_at timestamptz
);
CREATE INDEX staff_access_reviews_actor ON staff_access_reviews(actor_id,created_at DESC);
