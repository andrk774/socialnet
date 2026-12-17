-- No backfill. Until the user's first edit, marks use classic motion and the cursor trail is off.
CREATE TABLE user_action_animations (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    heart TEXT NOT NULL DEFAULT 'classic' CHECK (heart IN ('classic','spark','glow','bubbles','off')),
    bookmark TEXT NOT NULL DEFAULT 'classic' CHECK (bookmark IN ('classic','spark','glow','bubbles','off')),
    cursor_trail BOOLEAN NOT NULL DEFAULT false,
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0)
);
