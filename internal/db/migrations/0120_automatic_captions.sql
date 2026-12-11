ALTER TABLE videos ADD COLUMN auto_captions boolean NOT NULL DEFAULT false;
ALTER TABLE video_captions ADD COLUMN source text NOT NULL DEFAULT 'author' CHECK(source IN ('author','automatic'));
CREATE TABLE video_caption_jobs (
 video_id uuid PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
 state text NOT NULL CHECK(state IN ('queued','processing','ready','no_speech','failed','author')),
 attempts integer NOT NULL DEFAULT 0,
 last_error text NOT NULL DEFAULT '',
 audio_removed_at timestamptz,
 available_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX video_caption_queue ON video_caption_jobs(available_at) WHERE state IN ('queued','processing');
