-- Voluntary foreground samples. No device identifiers, free-form URLs or message content.
CREATE TABLE audience_minutes (
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 bucket timestamptz NOT NULL DEFAULT date_trunc('minute',now()),
 section text NOT NULL,
 platform text NOT NULL,
 model text NOT NULL,
 os text NOT NULL,
 version text NOT NULL,
 PRIMARY KEY(user_id,bucket)
);
CREATE INDEX audience_minutes_bucket ON audience_minutes(bucket);
