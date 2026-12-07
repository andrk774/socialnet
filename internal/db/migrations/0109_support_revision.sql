ALTER TABLE support_tickets ADD COLUMN revision bigint NOT NULL DEFAULT 1;
CREATE INDEX support_tickets_queue ON support_tickets(kind,status,assignee_id,id DESC);
