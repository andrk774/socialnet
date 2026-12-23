-- Keep existing renewal choices. A new Premium membership starts as a single period.
ALTER TABLE subscriptions ALTER COLUMN auto_renew SET DEFAULT false;

-- The public preview is separate from paid text. An author can only add new
-- material to a subscription, never replace a product after checkout.
CREATE TABLE creator_products (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    author_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('subscription', 'digital')),
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 600),
    price bigint NOT NULL CHECK (price BETWEEN 1 AND 100000),
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 64000),
    archived boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_products_author_idx ON creator_products(author_id, id DESC);

-- One right per payment, including past periods, so that a late retry cannot
-- revive expired access. A null expiration belongs to a one-time purchase.
CREATE TABLE creator_purchases (
    transaction_id bigint PRIMARY KEY REFERENCES wallet_transactions,
    product_id bigint NOT NULL REFERENCES creator_products ON DELETE CASCADE,
    buyer_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz
);
CREATE INDEX creator_purchases_buyer_idx ON creator_purchases(buyer_id, product_id DESC, transaction_id DESC);
CREATE INDEX creator_purchases_product_idx ON creator_purchases(product_id);
