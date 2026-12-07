ALTER TABLE oauth_apps ADD COLUMN no_code BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE oauth_apps DROP CONSTRAINT oauth_apps_redirect_uris_check;
ALTER TABLE oauth_apps ADD CONSTRAINT oauth_apps_redirect_uris_check CHECK (
 (no_code AND cardinality(redirect_uris)=0) OR (NOT no_code AND cardinality(redirect_uris) BETWEEN 1 AND 10)
);
CREATE TABLE app_listings (
 app_id BIGINT PRIMARY KEY REFERENCES oauth_apps(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('miniapp','game','plugin')),
 category TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '' CHECK(char_length(description)<=3000),
 launch_url TEXT NOT NULL DEFAULT '',
 published BOOLEAN NOT NULL DEFAULT false,
 blocks JSONB NOT NULL DEFAULT '[]',
 revision BIGINT NOT NULL DEFAULT 1,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE app_editors (
 app_id BIGINT NOT NULL REFERENCES oauth_apps(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 accepted BOOLEAN NOT NULL DEFAULT false,
 PRIMARY KEY(app_id,user_id)
);
CREATE TABLE community_apps (
 community_id BIGINT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 app_id BIGINT NOT NULL REFERENCES oauth_apps(id) ON DELETE CASCADE,
 PRIMARY KEY(community_id,app_id)
);
