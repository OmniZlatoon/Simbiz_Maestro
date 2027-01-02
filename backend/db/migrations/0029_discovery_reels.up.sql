-- 0029_discovery_reels: the discovery pipeline for reels (DEC-0065).
--
-- reel_views: which reels a signed-in person has watched, so reels they saw
-- on an earlier visit go after the ones they have not seen. One row per person
-- and reel. Guests are not recorded here: their feed is a plain shuffle for
-- the visit (DEC-0065). Rows are personal data: they are deleted with the
-- account and after retention.reel_views_days (DEC-0018).
CREATE TABLE reel_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  first_viewed_at timestamptz NOT NULL DEFAULT now(),
  last_viewed_at timestamptz NOT NULL DEFAULT now(),
  view_count integer NOT NULL DEFAULT 1 CHECK (view_count >= 1)
);

CREATE UNIQUE INDEX reel_views_user_post_unique ON reel_views (user_id, post_id);
CREATE INDEX reel_views_post_idx ON reel_views (post_id);
CREATE INDEX reel_views_last_viewed_idx ON reel_views (last_viewed_at);

-- Pipeline settings (DEC-0006: configuration, not code):
-- - discovery.interest_share: percent of feed slots for content close to the
--   viewer's interests; the rest is open exploration (70 = 70% / 30%).
-- - retention.reel_views_days: watched-reel records are deleted after this.
INSERT INTO platform_config (key, value) VALUES
  ('discovery.interest_share', '70'::jsonb),
  ('retention.reel_views_days', '90'::jsonb)
ON CONFLICT (key) DO NOTHING;
