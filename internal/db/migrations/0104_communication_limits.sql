CREATE TABLE communication_limits (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 call_speakers integer NOT NULL DEFAULT 8 CHECK(call_speakers BETWEEN 2 AND 32),
 call_viewers integer NOT NULL DEFAULT 8 CHECK(call_viewers BETWEEN 1 AND 128),
 peer_live_viewers integer NOT NULL DEFAULT 8 CHECK(peer_live_viewers BETWEEN 1 AND 128),
 server_live_viewers integer NOT NULL DEFAULT 0 CHECK(server_live_viewers BETWEEN 0 AND 100000)
);
INSERT INTO communication_limits(id) VALUES(true);
