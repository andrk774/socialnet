CREATE TABLE platform_projects (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id BIGINT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('testers','crowd')),
 title TEXT NOT NULL CHECK(char_length(title) BETWEEN 3 AND 120),
 instructions TEXT NOT NULL CHECK(char_length(instructions) BETWEEN 1 AND 10000),
 version TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE platform_submissions (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 project_id BIGINT NOT NULL REFERENCES platform_projects(id) ON DELETE CASCADE,
 author_id BIGINT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('testers','crowd')),
 data JSONB NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 review TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crowd_one_answer ON platform_submissions(project_id,author_id) WHERE kind='crowd';
CREATE INDEX platform_project_kind ON platform_projects(kind,id);
CREATE INDEX platform_submission_project ON platform_submissions(project_id,id);
