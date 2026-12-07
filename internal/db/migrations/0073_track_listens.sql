-- One qualified listen per account, track and UTC day; not a count of Play clicks.
CREATE TABLE track_listens (
  track_id uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  PRIMARY KEY(track_id,user_id,day)
);
