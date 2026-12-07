-- Test advertising only. No wallet mutations or payment integration.
CREATE TABLE ad_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 enabled boolean NOT NULL DEFAULT false,
 cpm_kopecks bigint NOT NULL DEFAULT 0 CHECK(cpm_kopecks BETWEEN 0 AND 10000000)
);
INSERT INTO ad_settings(id) VALUES(true);
CREATE TABLE ad_campaigns (
 id bigserial PRIMARY KEY,
 owner_id bigint NOT NULL REFERENCES users(id),
 title text NOT NULL,
 body text NOT NULL,
 target_url text NOT NULL,
 advertiser text NOT NULL,
 budget_kopecks bigint NOT NULL CHECK(budget_kopecks BETWEEN 1 AND 1000000000),
 cpm_kopecks bigint NOT NULL DEFAULT 0,
 spent_milli_kopecks bigint NOT NULL DEFAULT 0 CHECK(spent_milli_kopecks >= 0),
 impressions bigint NOT NULL DEFAULT 0,
 clicks bigint NOT NULL DEFAULT 0,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','active','paused','rejected')),
 review_note text NOT NULL DEFAULT '',
 reviewed_by bigint REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ends_at > starts_at)
);
CREATE INDEX ad_campaign_owner ON ad_campaigns(owner_id,id DESC);
CREATE INDEX ad_campaign_active ON ad_campaigns(starts_at,ends_at) WHERE status='active';
CREATE TABLE ad_deliveries (
 token text PRIMARY KEY,
 campaign_id bigint NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
 viewer_id bigint NOT NULL REFERENCES users(id),
 day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
 created_at timestamptz NOT NULL DEFAULT now(),
 viewed boolean NOT NULL DEFAULT false,
 clicked boolean NOT NULL DEFAULT false,
 UNIQUE(campaign_id,viewer_id,day)
);
CREATE INDEX ad_delivery_viewer ON ad_deliveries(viewer_id,created_at DESC);
