CREATE TABLE android_runtime_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK (id),
 enabled boolean NOT NULL DEFAULT true,
 root_enabled boolean NOT NULL DEFAULT false
);
