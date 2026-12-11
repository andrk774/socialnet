-- Display corrections never create viewing events or affect author analytics.
CREATE TABLE view_adjustments (
    kind text NOT NULL CHECK (kind IN ('post','video')),
    target text NOT NULL CHECK (length(target) BETWEEN 1 AND 36),
    adjustment bigint NOT NULL DEFAULT 0 CHECK (adjustment BETWEEN -1000000000 AND 1000000000),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
    updated_by bigint REFERENCES users(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (kind,target)
);
