-- The ballot is a separate, explicitly published list. Never infer it from
-- the private playback queue. Its random identifier changes on takeover.
ALTER TABLE music_listen
    ADD COLUMN poll uuid[] CHECK (poll IS NULL OR (sharing AND cardinality(poll) BETWEEN 2 AND 3)),
    ADD COLUMN poll_round uuid NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE music_votes (
    owner_id bigint NOT NULL REFERENCES music_listen(user_id) ON DELETE CASCADE,
    voter_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    round_id uuid NOT NULL,
    track_id uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    PRIMARY KEY (owner_id, voter_id),
    CHECK (owner_id <> voter_id)
);
CREATE FUNCTION discard_music_votes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM music_votes WHERE owner_id = OLD.user_id AND round_id = OLD.poll_round;
    RETURN NEW;
END;
$$;
CREATE TRIGGER end_music_poll AFTER UPDATE OF poll_round ON music_listen
    FOR EACH ROW WHEN (OLD.poll IS NOT NULL AND OLD.poll_round <> NEW.poll_round)
    EXECUTE FUNCTION discard_music_votes();
