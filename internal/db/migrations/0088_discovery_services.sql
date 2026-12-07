-- Opt-in profiles, commerce, spoken audio and server-verified game results.
CREATE TABLE dating_profiles (
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 birth_date date NOT NULL, city text NOT NULL CHECK(char_length(city)<=100),
 bio text NOT NULL CHECK(char_length(bio) BETWEEN 1 AND 1000),
 interests text NOT NULL DEFAULT '' CHECK(char_length(interests)<=300),
 visible boolean NOT NULL DEFAULT false, boosted_until timestamptz,
 last_boost timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE dating_likes (
 sender_id bigint REFERENCES users(id) ON DELETE CASCADE,
 target_id bigint REFERENCES users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('like','super','pass')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(sender_id,target_id), CHECK(sender_id<>target_id)
);
CREATE INDEX dating_likes_incoming ON dating_likes(target_id,kind);
CREATE TABLE dating_superlike_events (
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX dating_superlike_quota ON dating_superlike_events(user_id,created_at);
CREATE TABLE market_products (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 seller_id bigint NOT NULL REFERENCES users(id),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 120),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=3000),
 category text NOT NULL CHECK(char_length(category) BETWEEN 1 AND 60),
 price bigint NOT NULL CHECK(price BETWEEN 1 AND 100000000),
 stock integer NOT NULL CHECK(stock BETWEEN 0 AND 100000),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE market_cart (
 user_id bigint REFERENCES users(id) ON DELETE CASCADE,
 product_id bigint REFERENCES market_products(id), quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 99),
 PRIMARY KEY(user_id,product_id)
);
CREATE TABLE market_orders (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 buyer_id bigint NOT NULL REFERENCES users(id), seller_id bigint NOT NULL REFERENCES users(id),
 product_id bigint NOT NULL REFERENCES market_products(id), title text NOT NULL,
 quantity integer NOT NULL CHECK(quantity>0), unit_price bigint NOT NULL CHECK(unit_price>0),
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','accepted','shipped','completed','cancelled')),
 tracking text NOT NULL DEFAULT '' CHECK(char_length(tracking)<=200),
 request_key text NOT NULL CHECK(char_length(request_key) BETWEEN 8 AND 64),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(buyer_id,request_key,product_id), CHECK(buyer_id<>seller_id)
);
CREATE TABLE loyalty_ledger (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 points bigint NOT NULL, reason text NOT NULL,
 source text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,source)
);
CREATE TABLE spoken_series (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, owner_id bigint NOT NULL REFERENCES users(id),
 kind text NOT NULL CHECK(kind IN ('podcast','audiobook')),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 160),
 description text NOT NULL CHECK(char_length(description)<=2000),
 category text NOT NULL CHECK(char_length(category) BETWEEN 1 AND 60),
 published boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE spoken_episodes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 series_id bigint NOT NULL REFERENCES spoken_series(id) ON DELETE CASCADE,
 track_id uuid NOT NULL REFERENCES tracks(id), title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 200),
 position integer NOT NULL CHECK(position BETWEEN 1 AND 10000), UNIQUE(series_id,position), UNIQUE(series_id,track_id)
);
CREATE TABLE spoken_subscriptions (
 user_id bigint REFERENCES users(id) ON DELETE CASCADE, series_id bigint REFERENCES spoken_series(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id,series_id)
);
CREATE TABLE spoken_progress (
 user_id bigint REFERENCES users(id) ON DELETE CASCADE, episode_id bigint REFERENCES spoken_episodes(id) ON DELETE CASCADE,
 seconds integer NOT NULL CHECK(seconds>=0), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,episode_id)
);
CREATE TABLE game_achievements (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, app_id bigint NOT NULL REFERENCES oauth_apps(id) ON DELETE CASCADE,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 100), threshold bigint NOT NULL CHECK(threshold BETWEEN 1 AND 1000000000)
);
CREATE TABLE game_scores (
 app_id bigint REFERENCES oauth_apps(id) ON DELETE CASCADE, user_id bigint REFERENCES users(id) ON DELETE CASCADE,
 score bigint NOT NULL CHECK(score BETWEEN 0 AND 1000000000), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(app_id,user_id)
);
ALTER TABLE ad_campaigns ADD COLUMN target_city text NOT NULL DEFAULT '' CHECK(char_length(target_city)<=100);
