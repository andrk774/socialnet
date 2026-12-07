CREATE TABLE ui_translations (
 locale text NOT NULL CHECK (locale IN ('ru','en')),
 key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 100),
 value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 4000),
 revision bigint NOT NULL CHECK (revision > 0),
 reviewed_revision bigint NOT NULL DEFAULT 0,
 published_revision bigint NOT NULL DEFAULT 0,
 published_value text,
 updated_by bigint REFERENCES users(id) ON DELETE SET NULL,
 reviewed_by bigint REFERENCES users(id) ON DELETE SET NULL,
 published_by bigint REFERENCES users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 published_at timestamptz,
 PRIMARY KEY(locale,key)
);
