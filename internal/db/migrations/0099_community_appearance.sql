ALTER TABLE communities ADD COLUMN avatar_media_id UUID REFERENCES media(id) ON DELETE SET NULL;
ALTER TABLE communities ADD COLUMN cover_media_id UUID REFERENCES media(id) ON DELETE SET NULL;
