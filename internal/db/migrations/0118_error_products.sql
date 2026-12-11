ALTER TABLE error_groups ADD COLUMN product text NOT NULL DEFAULT 'socialnet' CHECK(product IN ('socialnet','messenger','cloudbox'));
ALTER TABLE error_groups DROP CONSTRAINT error_groups_source_check;
ALTER TABLE error_groups ADD CONSTRAINT error_groups_source_check CHECK(source IN ('server','web','android','worker'));
CREATE INDEX error_groups_product_recent ON error_groups(product,last_seen DESC);
