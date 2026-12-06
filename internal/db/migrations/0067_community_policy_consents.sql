ALTER TABLE consent_log DROP CONSTRAINT consent_log_document_check;
ALTER TABLE consent_log ADD CONSTRAINT consent_log_document_check
 CHECK (document IN ('terms', 'privacy', 'consent', 'age18', 'community', 'moderation'));
