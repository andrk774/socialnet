CREATE INDEX messages_body_search_idx ON messages
 USING gin (lower(body) gin_trgm_ops)
 WHERE deleted_at IS NULL AND ciphertext IS NULL;
