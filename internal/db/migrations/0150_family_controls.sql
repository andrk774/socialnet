-- One trusted adult per owner, multiple relatives per trusted adult. Either
-- unfollow, block or account removal breaks a link and erases the PIN.
CREATE TABLE family_controls (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id BIGINT UNIQUE NOT NULL,
    guardian_id BIGINT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'friends' CHECK (mode IN ('friends','private')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    accepted_at TIMESTAMPTZ,
    pin_hash TEXT,
    CHECK ((accepted_at IS NULL) = (pin_hash IS NULL)),
    FOREIGN KEY (owner_id, guardian_id) REFERENCES follows(follower_id,followee_id) ON DELETE CASCADE,
    FOREIGN KEY (guardian_id, owner_id) REFERENCES follows(follower_id,followee_id) ON DELETE CASCADE
);
CREATE INDEX family_controls_guardian ON family_controls(guardian_id);

-- Release policy is per verified local artifact, never the uploaded filename.
CREATE TABLE android_rollouts (
    sha256 TEXT PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    percent SMALLINT NOT NULL DEFAULT 100 CHECK (percent BETWEEN 0 AND 100),
    revision BIGINT NOT NULL DEFAULT 1,
    paused BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE android_release_health (
    sha256 TEXT NOT NULL REFERENCES android_rollouts(sha256) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    crashed_at TIMESTAMPTZ,
    PRIMARY KEY (sha256,user_id)
);
CREATE INDEX android_health_expiry ON android_release_health(reported_at);
CREATE INDEX android_health_account ON android_release_health(user_id);
