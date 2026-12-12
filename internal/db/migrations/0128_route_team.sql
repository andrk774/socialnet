CREATE TABLE route_team (
 route_id uuid NOT NULL REFERENCES routes ON DELETE CASCADE,
 user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('viewer','editor')),
 PRIMARY KEY(route_id,user_id)
);
CREATE TABLE route_entries (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 route_id uuid NOT NULL REFERENCES routes ON DELETE CASCADE,
 author_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('proposal','report')),
 body text NOT NULL,
 photo_id uuid REFERENCES media ON DELETE SET NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','approved','rejected'))
);
CREATE INDEX route_entries_order ON route_entries(route_id,id);
CREATE INDEX route_entries_photo ON route_entries(photo_id) WHERE photo_id IS NOT NULL;
