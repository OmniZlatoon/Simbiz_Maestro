-- 0030_boosts: boosts in Sponsored slots of the discovery pipeline (DEC-0065,
-- DEC-0066).
--
-- boosts: one row per boost of a product, a store or a reel post. Boosted
-- items take the Sponsored slots of the pipeline feeds (at most 1 in every
-- discovery.sponsored_every items) while now() is in [starts_at, ends_at) and
-- the boost has not been ended early.
-- - source 'granted': switched on by staff in the admin portal (Admin or
--   Super Admin); staff may change its dates or end it.
-- - source 'purchased': bought by the vendor (payment is not built yet,
--   FR-BILL-011). Staff can never change or end one (DEC-0066).
-- store_id is the store the item belongs to (for listing and clean-up); a
-- boost on an item that is hidden or removed is simply not shown.
CREATE TABLE boosts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('product', 'store', 'post')),
  target_id uuid NOT NULL,
  store_id uuid NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('granted', 'purchased')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  ended_at timestamptz,
  ended_by uuid REFERENCES users (id) ON DELETE SET NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT boosts_period_valid CHECK (ends_at > starts_at)
);

CREATE INDEX boosts_period_idx ON boosts (target_type, ends_at, starts_at) WHERE ended_at IS NULL;
CREATE INDEX boosts_target_idx ON boosts (target_type, target_id);
CREATE INDEX boosts_store_idx ON boosts (store_id);

INSERT INTO permissions (key, description) VALUES
  ('boosts.manage', 'Switch boosts on, change their dates and end them early; boosts vendors paid for stay read-only')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('admin',       'boosts.manage'),
  ('super_admin', 'boosts.manage')
ON CONFLICT DO NOTHING;

-- discovery.sponsored_every: one Sponsored slot in every N items (6 = at most
-- 1 in every 6, DEC-0065). Configuration, not code (DEC-0006).
INSERT INTO platform_config (key, value) VALUES
  ('discovery.sponsored_every', '6'::jsonb)
ON CONFLICT (key) DO NOTHING;
