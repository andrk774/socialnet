-- Do not enable sales or change the current documents on installation.
CREATE TABLE legal_operators (
    revision integer PRIMARY KEY CHECK (revision > 0),
    name text NOT NULL,
    inn text NOT NULL,
    address text NOT NULL,
    email text NOT NULL,
    published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE checkout_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    version integer NOT NULL DEFAULT 1,
    shop_id text NOT NULL,
    key_enc bytea NOT NULL,
    vat_code integer NOT NULL CHECK (vat_code BETWEEN 1 AND 12),
    tax_system_code integer NOT NULL CHECK (tax_system_code BETWEEN 0 AND 6),
    webhook_confirmed boolean NOT NULL,
    is_test boolean NOT NULL,
    shop_active boolean NOT NULL,
    shop_inn text NOT NULL,
    receipts_enabled boolean NOT NULL,
    receipt_provider text NOT NULL,
    verified_at timestamptz NOT NULL,
    enabled boolean NOT NULL DEFAULT false,
    last_event text NOT NULL DEFAULT '',
    last_event_at timestamptz,
    last_receipt text NOT NULL DEFAULT '',
    last_receipt_at timestamptz,
    CHECK (NOT enabled OR (NOT is_test AND shop_active AND receipts_enabled AND webhook_confirmed))
);
