-- History is read by listener and date. The existing primary key starts with track_id.
CREATE INDEX track_listens_user_day_idx ON track_listens (user_id, day DESC, track_id);
