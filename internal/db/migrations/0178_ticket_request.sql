-- Older clients omit the key. PostgreSQL treats NULL keys as distinct.
ALTER TABLE support_tickets ADD COLUMN request_id uuid;
CREATE UNIQUE INDEX support_tickets_request ON support_tickets(owner_id,request_id);
