CREATE TABLE album_members (
 album_id bigint NOT NULL REFERENCES photo_albums ON DELETE CASCADE,
 user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
 PRIMARY KEY(album_id,user_id)
);
CREATE INDEX album_members_user ON album_members(user_id);
CREATE TABLE album_contributions (
 album_id bigint NOT NULL REFERENCES photo_albums ON DELETE CASCADE,
 media_id uuid NOT NULL REFERENCES media ON DELETE CASCADE,
 author_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
 caption text NOT NULL,
 PRIMARY KEY(album_id,media_id)
);
CREATE INDEX album_contributions_media ON album_contributions(media_id);
CREATE TABLE album_actions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 album_id bigint NOT NULL REFERENCES photo_albums ON DELETE CASCADE,
 actor_id bigint NOT NULL,
 action text NOT NULL,
 media_id uuid,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX album_actions_recent ON album_actions(album_id,id DESC);
