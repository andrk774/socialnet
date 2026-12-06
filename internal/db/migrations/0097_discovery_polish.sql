CREATE TABLE saved_videos (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id, video_id)
);

-- UI preferences belong to an account and survive switching browsers/devices.
ALTER TABLE news_preferences ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE news_preferences ADD COLUMN collapsed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE feed_preferences ADD COLUMN onboarding_done BOOLEAN NOT NULL DEFAULT false;
