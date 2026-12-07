-- Locations are explicitly selected by authors; never inferred from EXIF or
-- a user's live/nearby location. A photo's own location is owner-only.
ALTER TABLE posts ADD COLUMN location JSONB;
ALTER TABLE media ADD COLUMN location JSONB;
ALTER TABLE posts ADD CONSTRAINT posts_location_valid CHECK (location IS NULL OR (
 jsonb_typeof(location)='object' AND location ?& ARRAY['lat','lon','name']
 AND jsonb_typeof(location->'lat')='number' AND jsonb_typeof(location->'lon')='number'
 AND (location->>'lat')::float8 BETWEEN -90 AND 90
 AND (location->>'lon')::float8 BETWEEN -180 AND 180
 AND jsonb_typeof(location->'name')='string' AND length(location->>'name')<=160));
ALTER TABLE media ADD CONSTRAINT media_location_valid CHECK (location IS NULL OR (
 jsonb_typeof(location)='object' AND location ?& ARRAY['lat','lon','name']
 AND jsonb_typeof(location->'lat')='number' AND jsonb_typeof(location->'lon')='number'
 AND (location->>'lat')::float8 BETWEEN -90 AND 90
 AND (location->>'lon')::float8 BETWEEN -180 AND 180
 AND jsonb_typeof(location->'name')='string' AND length(location->>'name')<=160));
CREATE INDEX posts_location_lat_date_idx ON posts (((location->>'lat')::float8), created_at DESC)
 WHERE location IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX media_location_owner_date_idx ON media (owner_id, created_at DESC)
 WHERE location IS NOT NULL AND NOT is_sticker AND NOT archived AND upload_purpose<>'message';
