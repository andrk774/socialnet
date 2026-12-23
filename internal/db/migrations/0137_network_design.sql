-- One published design per installation. A revert is a new revision.
CREATE TABLE network_design (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 0,
    design jsonb NOT NULL,
    previous jsonb
);
INSERT INTO network_design (design)
VALUES ('{"name":"socialnet","mark":"S","tagline":"","palette":"blue","home":[],"disabled":[]}');
