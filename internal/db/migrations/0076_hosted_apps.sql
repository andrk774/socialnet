ALTER TABLE app_listings ADD COLUMN hosted_code JSONB;
ALTER TABLE app_listings ADD CONSTRAINT app_hosted_code_object CHECK (
 hosted_code IS NULL OR jsonb_typeof(hosted_code) = 'object'
);
