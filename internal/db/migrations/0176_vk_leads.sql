-- VK lead ids have meaning only within their community.
CREATE TABLE vk_form_leads (
 group_id bigint NOT NULL CHECK (group_id>0),
 lead_id bigint NOT NULL CHECK (lead_id>0),
 submission_id uuid NOT NULL UNIQUE REFERENCES form_submissions(id) ON DELETE CASCADE,
 PRIMARY KEY(group_id,lead_id)
);
CREATE TABLE vk_form_events (
 group_id bigint NOT NULL,
 event_id text NOT NULL,
 lead_id bigint NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(group_id,event_id),
 FOREIGN KEY(group_id,lead_id) REFERENCES vk_form_leads(group_id,lead_id) ON DELETE CASCADE
);
