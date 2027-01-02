-- 0031_store_plans: 30-day trial, paid store plans, add-ons and Fapshi
-- payments (DEC-0067).
--
-- One plan covers the whole vendor (all its stores). A vendor is public only
-- while a period in vendor_plan_periods covers now: the trial first, then
-- paid Growth or Business periods. Without one, the vendor's stores,
-- products, posts and reels leave every public surface; nothing is deleted.
-- Products above the allowance (plan spaces + extra spaces) are paused
-- (status 'paused') and come back when the allowance allows.

-- Plans: values are configuration, not code (BR-032); the portal edits them.
-- config keys: product_spaces, reel_max_seconds, reels_per_month,
-- price_monthly, price_weekly (FCFA; null = not sold that way), trial_days
-- (trial only), analytics, extras, sort_order.
INSERT INTO plans (code, name, is_active, config) VALUES
  ('trial', '{"en":"Free trial","fr":"Essai gratuit"}', true,
   '{"trial_days":30,"product_spaces":50,"reel_max_seconds":30,"reels_per_month":8,"price_monthly":null,"price_weekly":null,"analytics":"basic","extras":[],"sort_order":0}'),
  ('growth', '{"en":"Growth","fr":"Croissance"}', true,
   '{"product_spaces":40,"reel_max_seconds":120,"reels_per_month":30,"price_monthly":3000,"price_weekly":799,"analytics":"views_enquiries","extras":["store_customisation"],"sort_order":1}'),
  ('business', '{"en":"Business","fr":"Business"}', true,
   '{"product_spaces":150,"reel_max_seconds":180,"reels_per_month":60,"price_monthly":7000,"price_weekly":1799,"analytics":"detailed","extras":["store_customisation","staff_accounts"],"sort_order":2}')
ON CONFLICT (code) DO NOTHING;

-- Add-on prices (FCFA).
INSERT INTO platform_config (key, value) VALUES
  ('billing.extra_space_price', '200'::jsonb),
  ('billing.extra_space_days', '30'::jsonb),
  ('billing.boost_price_3_days', '500'::jsonb),
  ('billing.boost_price_7_days', '1000'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Payments to the platform (FR-BILL-005: never buyer-to-vendor goods
-- payments). One row per checkout; status mirrors Fapshi's, and a payment is
-- fulfilled once, after the server confirmed it with Fapshi.
CREATE TABLE billing_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendors (id) ON DELETE CASCADE,
  user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  purpose text NOT NULL CHECK (purpose IN ('plan', 'extra_spaces', 'boost')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  amount integer NOT NULL CHECK (amount >= 100),
  currency text NOT NULL DEFAULT 'XAF' CHECK (currency = 'XAF'),
  provider text NOT NULL DEFAULT 'fapshi' CHECK (provider IN ('fapshi')),
  provider_trans_id text UNIQUE,
  checkout_url text,
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'pending', 'successful', 'failed', 'expired')),
  medium text,
  last_checked_at timestamptz,
  confirmed_at timestamptz,
  fulfilled_at timestamptz,
  fulfilment jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX billing_payments_vendor_idx ON billing_payments (vendor_id, created_at DESC);
CREATE INDEX billing_payments_open_idx ON billing_payments (created_at) WHERE status IN ('created', 'pending');

CREATE TRIGGER billing_payments_set_updated_at
  BEFORE UPDATE ON billing_payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Periods a vendor is covered: the trial (once per vendor) and paid periods.
-- The period covering now with the latest start is the current plan; later
-- rows are queued (a renewal or a lower plan starts when the current ends).
CREATE TABLE vendor_plan_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendors (id) ON DELETE CASCADE,
  plan_code text NOT NULL REFERENCES plans (code) ON UPDATE CASCADE,
  billing text NOT NULL CHECK (billing IN ('trial', 'weekly', 'monthly')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  -- Set when an upgrade ended this period early (the original end is kept).
  cut_short_from timestamptz,
  -- Set when an upgrade replaced a queued period before it began; its value
  -- moved into the new period. Cancelled periods never cover the vendor.
  cancelled_at timestamptz,
  source text NOT NULL CHECK (source IN ('trial', 'backfill', 'payment')),
  payment_id uuid REFERENCES billing_payments (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vendor_plan_periods_valid CHECK (ends_at > starts_at),
  CONSTRAINT vendor_plan_periods_trial_plan CHECK ((billing = 'trial') = (plan_code = 'trial'))
);

CREATE UNIQUE INDEX vendor_plan_periods_one_trial ON vendor_plan_periods (vendor_id) WHERE billing = 'trial';
CREATE INDEX vendor_plan_periods_vendor_idx ON vendor_plan_periods (vendor_id, ends_at) WHERE cancelled_at IS NULL;
CREATE UNIQUE INDEX vendor_plan_periods_payment_unique ON vendor_plan_periods (payment_id) WHERE payment_id IS NOT NULL;

-- Extra product spaces bought on top of a paid plan (FR-BILL-010).
CREATE TABLE vendor_extra_spaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendors (id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 500),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  payment_id uuid UNIQUE REFERENCES billing_payments (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vendor_extra_spaces_valid CHECK (ends_at > starts_at)
);

CREATE INDEX vendor_extra_spaces_vendor_idx ON vendor_extra_spaces (vendor_id, ends_at);

-- Every vendor gets its trial when the vendor row is created (DEC-0067).
CREATE FUNCTION start_vendor_trial() RETURNS trigger AS $$
DECLARE
  days integer;
BEGIN
  SELECT COALESCE((config ->> 'trial_days')::integer, 30) INTO days FROM plans WHERE code = 'trial';
  INSERT INTO vendor_plan_periods (vendor_id, plan_code, billing, starts_at, ends_at, source)
  VALUES (NEW.id, 'trial', 'trial', NEW.created_at, NEW.created_at + make_interval(days => COALESCE(days, 30)), 'trial')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER vendors_start_trial
  AFTER INSERT ON vendors
  FOR EACH ROW EXECUTE FUNCTION start_vendor_trial();

-- Existing vendors: the trial counts from when their vendor account was
-- created (DEC-0067), so some trials may already have ended.
INSERT INTO vendor_plan_periods (vendor_id, plan_code, billing, starts_at, ends_at, source)
SELECT v.id, 'trial', 'trial', v.created_at, v.created_at + interval '30 days', 'backfill'
FROM vendors v
ON CONFLICT DO NOTHING;

-- Products above the allowance are paused by the system, never deleted.
ALTER TABLE products DROP CONSTRAINT products_status_check;
ALTER TABLE products ADD CONSTRAINT products_status_check
  CHECK (status IN ('draft', 'pending_review', 'published', 'rejected', 'archived', 'removed', 'suspended', 'paused'));
ALTER TABLE products ADD COLUMN paused_at timestamptz;

-- Portal: plan values (Super Admin) and the payments list (Admin, Super Admin).
INSERT INTO permissions (key, description) VALUES
  ('billing.view', 'View store plans, vendor subscriptions and payments in the admin portal'),
  ('billing.manage', 'Change store plan prices, product spaces and reel limits')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('admin',       'billing.view'),
  ('super_admin', 'billing.view'),
  ('super_admin', 'billing.manage')
ON CONFLICT DO NOTHING;
