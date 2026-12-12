CREATE TABLE event_reminders (
 user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
 event_id bigint NOT NULL REFERENCES events ON DELETE CASCADE,
 minutes integer NOT NULL CHECK(minutes BETWEEN 1 AND 10080),
 PRIMARY KEY(user_id,event_id)
);
CREATE INDEX event_reminders_by_event ON event_reminders(event_id);
