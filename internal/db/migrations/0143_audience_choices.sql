-- Absence of a row means that demographic analysis is disabled.
CREATE TABLE audience_choices(
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 consented_at timestamptz NOT NULL DEFAULT now()
);
-- Only a fixed channel name is kept, never the referring URL.
ALTER TABLE product_events ADD COLUMN source text NOT NULL DEFAULT 'unknown'
 CHECK (source IN ('direct','search','social','mail','invite','other','unknown'));
CREATE TABLE audience_counts(
 day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
 kind text NOT NULL CHECK(kind IN ('registration','departure')),
 category text NOT NULL CHECK(category IN ('direct','search','social','mail','invite','other','unknown','privacy','quality','time','content','unused')),
 amount bigint NOT NULL DEFAULT 1,
 PRIMARY KEY(day,kind,category)
);
CREATE TABLE audience_weeks(
 monday date PRIMARY KEY,
 active bigint NOT NULL, joined bigint NOT NULL, departed bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
