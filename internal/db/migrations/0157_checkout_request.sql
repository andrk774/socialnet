-- Older clients leave this NULL. Existing payment IDs and balances stay unchanged.
SET LOCAL lock_timeout = '3s';
ALTER TABLE payments ADD COLUMN checkout_request_id uuid;
CREATE UNIQUE INDEX payments_user_request_uidx ON payments(user_id, checkout_request_id)
    WHERE checkout_request_id IS NOT NULL;
