ALTER TABLE payments ADD COLUMN receipt_vat_code integer, ADD COLUMN receipt_tax_system_code integer;

-- Provider observations are independent of credits: repeat events cannot mint coins.
CREATE TABLE finance_events (
    payment_id uuid NOT NULL REFERENCES payments(id),
    kind text NOT NULL,
    status text NOT NULL,
    observed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(payment_id, kind, status)
);
CREATE INDEX finance_observed ON finance_events(observed_at DESC);

-- Reserve one idempotence key for the current unrefunded balance.
CREATE TABLE finance_refunds (
    request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id uuid NOT NULL REFERENCES payments(id),
    actor_id bigint NOT NULL REFERENCES users(id),
    amount_kopecks bigint NOT NULL CHECK(amount_kopecks > 0),
    state text NOT NULL DEFAULT 'submitting' CHECK(state IN ('submitting','pending','succeeded','canceled')),
    provider_id text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX finance_one_refund ON finance_refunds(payment_id) WHERE state IN ('submitting','pending');
CREATE INDEX payments_chronology ON payments(created_at DESC, id DESC);
