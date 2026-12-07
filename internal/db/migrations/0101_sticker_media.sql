-- Keep sticker assets available to chats but out of the personal photo library.
ALTER TABLE media ADD COLUMN is_sticker BOOLEAN NOT NULL DEFAULT false;
UPDATE media m SET is_sticker=true
WHERE EXISTS(SELECT 1 FROM custom_stickers s WHERE s.id=m.id);
