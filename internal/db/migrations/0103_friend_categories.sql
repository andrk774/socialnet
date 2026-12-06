CREATE TABLE friend_categories (
 owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 friend_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 categories text[] NOT NULL DEFAULT '{}',
 PRIMARY KEY(owner_id,friend_id),
 FOREIGN KEY(owner_id,friend_id) REFERENCES follows(follower_id,followee_id) ON DELETE CASCADE,
 FOREIGN KEY(friend_id,owner_id) REFERENCES follows(follower_id,followee_id) ON DELETE CASCADE
);
