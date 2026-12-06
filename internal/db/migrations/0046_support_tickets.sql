CREATE TABLE support_tickets (
 id BIGSERIAL PRIMARY KEY,
 owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
 status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_owner ON support_tickets(owner_id,id DESC);
CREATE TABLE support_replies (
 id BIGSERIAL PRIMARY KEY,
 ticket_id BIGINT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
 author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 staff BOOLEAN NOT NULL DEFAULT false,
 body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX support_replies_thread ON support_replies(ticket_id,id);
