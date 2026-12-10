ALTER TABLE videos ADD COLUMN mp4_renditions text[] NOT NULL DEFAULT '{}';
UPDATE videos SET mp4_renditions = ARRAY[mp4] WHERE mp4 IS NOT NULL;
