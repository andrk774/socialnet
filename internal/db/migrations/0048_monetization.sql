CREATE TABLE monetization_plan (
 id integer PRIMARY KEY CHECK (id = 1), version integer NOT NULL DEFAULT 0,
 data jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO monetization_plan(id) VALUES (1);
CREATE TABLE product_events (
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 event text NOT NULL CHECK(event IN ('session','store_view','buy_click')),
 bucket timestamptz NOT NULL DEFAULT date_trunc('hour', now()),
 PRIMARY KEY(user_id,event,bucket)
);
CREATE INDEX product_events_time_idx ON product_events(bucket);
