-- Remember why an image was uploaded. Chat attachments remain accessible to
-- conversation participants but do not become personal gallery entries.
ALTER TABLE media ADD COLUMN upload_purpose TEXT NOT NULL DEFAULT 'legacy'
 CHECK (upload_purpose IN ('legacy','photo','message'));

-- Old clients did not specify a purpose. Preserve deliberate album/public uses.
UPDATE media m SET upload_purpose='message'
WHERE m.album_id IS NULL AND NOT m.is_sticker
 AND EXISTS (SELECT 1 FROM message_attachments a WHERE a.media_id=m.id)
 AND NOT EXISTS (SELECT 1 FROM post_media p WHERE p.media_id=m.id)
 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.avatar_media_id=m.id)
 AND NOT EXISTS (SELECT 1 FROM profile_covers p WHERE p.media_id=m.id)
 AND NOT EXISTS (SELECT 1 FROM stories s WHERE s.media_id=m.id)
 AND NOT EXISTS (SELECT 1 FROM articles a WHERE a.cover_media_id=m.id OR strpos(a.body,m.id::text)>0)
 AND NOT EXISTS (SELECT 1 FROM comments c WHERE m.id=ANY(c.media_ids))
 AND NOT EXISTS (SELECT 1 FROM communities c WHERE c.avatar_media_id=m.id OR c.cover_media_id=m.id)
 AND NOT EXISTS (SELECT 1 FROM route_points p WHERE p.photo_id=m.id);
