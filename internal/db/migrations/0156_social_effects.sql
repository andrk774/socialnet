-- Pausing motion preserves all per-action choices.
ALTER TABLE user_action_animations
    ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN messages TEXT NOT NULL DEFAULT 'lift' CHECK (messages IN ('lift','pop','fade','off')),
    ADD COLUMN receipts TEXT NOT NULL DEFAULT 'draw' CHECK (receipts IN ('draw','glow','pop','off')),
    ADD COLUMN notifications TEXT NOT NULL DEFAULT 'swing' CHECK (notifications IN ('swing','pop','glow','off')),
    ADD COLUMN friends TEXT NOT NULL DEFAULT 'pop' CHECK (friends IN ('pop','lift','glow','off')),
    ADD COLUMN subscriptions TEXT NOT NULL DEFAULT 'glow' CHECK (subscriptions IN ('glow','pop','lift','off')),
    ADD COLUMN stories TEXT NOT NULL DEFAULT 'zoom' CHECK (stories IN ('zoom','slide','fade','off')),
    ADD COLUMN music TEXT NOT NULL DEFAULT 'slide' CHECK (music IN ('slide','spin','fade','off')),
    ADD COLUMN comments TEXT NOT NULL DEFAULT 'lift' CHECK (comments IN ('lift','fade','pop','off')),
    ADD COLUMN navigation TEXT NOT NULL DEFAULT 'glow' CHECK (navigation IN ('glow','slide','pop','off')),
    ADD COLUMN gifts TEXT NOT NULL DEFAULT 'swing' CHECK (gifts IN ('swing','lift','pop','off')),
    ADD COLUMN coins TEXT NOT NULL DEFAULT 'spin' CHECK (coins IN ('spin','pop','glow','off')),
    ADD COLUMN search TEXT NOT NULL DEFAULT 'scan' CHECK (search IN ('scan','zoom','swing','off'));
