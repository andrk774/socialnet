CREATE TABLE community_workflows (
 id bigserial PRIMARY KEY,
 community_id bigint NOT NULL REFERENCES communities(id),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
 steps jsonb NOT NULL CHECK(jsonb_typeof(steps)='array' AND jsonb_array_length(steps) BETWEEN 1 AND 10),
 enabled boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX community_workflows_community ON community_workflows(community_id);
CREATE TABLE workflow_runs (
 id uuid PRIMARY KEY,
 workflow_id bigint NOT NULL REFERENCES community_workflows(id),
 community_id bigint NOT NULL REFERENCES communities(id),
 initiator_id bigint NOT NULL REFERENCES users(id),
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
 description text NOT NULL CHECK(length(description)<=4000),
 steps jsonb NOT NULL,
 current_step integer NOT NULL DEFAULT 0 CHECK(current_step>=0),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
 decisions jsonb NOT NULL DEFAULT '[]',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workflow_runs_inbox ON workflow_runs(community_id,updated_at DESC);
