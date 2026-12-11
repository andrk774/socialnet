ALTER TABLE community_workflows
 ADD COLUMN trigger_kind text NOT NULL DEFAULT 'manual' CHECK(trigger_kind IN ('manual','interval','webhook')),
 ADD COLUMN trigger_minutes integer NOT NULL DEFAULT 60 CHECK(trigger_minutes BETWEEN 5 AND 10080),
 ADD COLUMN trigger_actor_id bigint REFERENCES users(id),
 ADD COLUMN trigger_title text NOT NULL DEFAULT '' CHECK(length(trigger_title)<=160),
 ADD COLUMN trigger_description text NOT NULL DEFAULT '' CHECK(length(trigger_description)<=4000),
 ADD COLUMN trigger_token_hash text NOT NULL DEFAULT '',
 ADD COLUMN next_trigger_at timestamptz,
 ADD COLUMN trigger_last_error text NOT NULL DEFAULT '';
CREATE INDEX workflow_triggers_due ON community_workflows(next_trigger_at) WHERE enabled AND trigger_kind='interval';
CREATE TABLE workflow_launches (
 workflow_id bigint NOT NULL REFERENCES community_workflows(id),
 event_hash text NOT NULL,
 payload_hash text NOT NULL,
 run_id uuid NOT NULL REFERENCES workflow_runs(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workflow_id,event_hash)
);
