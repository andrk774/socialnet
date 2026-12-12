CREATE TABLE wall_pins (
 community BOOLEAN NOT NULL,
 wall_id BIGINT NOT NULL,
 post_id BIGINT NOT NULL UNIQUE REFERENCES posts(id) ON DELETE CASCADE,
 PRIMARY KEY(community,wall_id)
);
