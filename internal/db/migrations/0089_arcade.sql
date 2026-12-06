CREATE TABLE arcade_saves (
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 game text NOT NULL CHECK(game IN ('tetris','snake','merge','mines','sudoku')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=1048576),
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,game)
);
CREATE TABLE arcade_runs (
 id uuid PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 seed bigint NOT NULL CHECK(seed BETWEEN 1 AND 4294967295), mode text NOT NULL CHECK(mode IN ('classic','sprint')),
 created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
 score integer, lines integer, ticks integer, won boolean,
 CHECK((finished_at IS NULL AND score IS NULL) OR (finished_at IS NOT NULL AND score>=0 AND lines>=0 AND ticks BETWEEN 0 AND 36000))
);
CREATE INDEX arcade_runs_user_time ON arcade_runs(user_id,created_at DESC);
CREATE INDEX arcade_runs_ranking ON arcade_runs(mode,score DESC) WHERE finished_at IS NOT NULL;
