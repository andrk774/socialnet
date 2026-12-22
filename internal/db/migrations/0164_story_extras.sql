-- Optional extras preserve the existing photo / video story contract.
ALTER TABLE stories ADD COLUMN music_id uuid REFERENCES tracks(id) ON DELETE SET NULL,
 ADD COLUMN poll_options text[] CHECK (cardinality(poll_options) BETWEEN 2 AND 5);
CREATE TABLE story_ballots (
 story_id bigint REFERENCES stories(id) ON DELETE CASCADE,
 voter bigint REFERENCES users(id) ON DELETE CASCADE,
 choice smallint NOT NULL CHECK (choice BETWEEN 1 AND 5),
 PRIMARY KEY (story_id,voter)
);
CREATE INDEX story_ballots_owner ON story_ballots(voter);
CREATE INDEX clip_progress_by_viewer ON clip_progress(user_id,post_id);
