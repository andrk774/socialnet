-- A package's decoded quota is enforced by the API (MINI_APP_MAX_MIB).
-- JSON may expand each byte to six characters; retain a database safety cap.
ALTER TABLE app_previews DROP CONSTRAINT app_previews_code_check;
ALTER TABLE app_previews ADD CONSTRAINT app_previews_code_check
 CHECK (octet_length(code::text) <= 536870912);
