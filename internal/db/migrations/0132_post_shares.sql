-- One share per member and post, independent of the device and destination.
CREATE TABLE post_shares (
    post_id bigint NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, user_id)
);
CREATE INDEX post_shares_user_idx ON post_shares(user_id);
