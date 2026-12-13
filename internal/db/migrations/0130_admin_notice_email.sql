ALTER TABLE admin_notification_batches
 ADD COLUMN send_email boolean NOT NULL DEFAULT false,
 ADD COLUMN email_queued integer NOT NULL DEFAULT 0;
ALTER TABLE admin_notification_requests ADD COLUMN email_queued boolean NOT NULL DEFAULT false;
ALTER TABLE mail_outbox ADD COLUMN notice_user_id bigint REFERENCES users(id) ON DELETE CASCADE;
