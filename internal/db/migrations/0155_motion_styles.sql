-- Preserve the original cursor_trail on/off flag, including for older clients.
ALTER TABLE user_action_animations
    ADD COLUMN cursor_style TEXT NOT NULL DEFAULT 'glow' CHECK (cursor_style IN ('glow','spark','bubbles','ribbons')),
    ADD COLUMN page_loader TEXT NOT NULL DEFAULT 'ring' CHECK (page_loader IN ('ring','bar','wave','dots','off')),
    ADD COLUMN download TEXT NOT NULL DEFAULT 'ring' CHECK (download IN ('ring','bar','wave','dots','off')),
    ADD COLUMN carousel TEXT NOT NULL DEFAULT 'slide' CHECK (carousel IN ('slide','coverflow','fade','off')),
    ADD COLUMN cart TEXT NOT NULL DEFAULT 'fly' CHECK (cart IN ('fly','pulse','off'));
