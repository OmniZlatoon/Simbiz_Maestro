-- Revert 0031_store_plans. Paused products go back to published.
DELETE FROM role_permissions WHERE permission_key IN ('billing.view', 'billing.manage');
DELETE FROM permissions WHERE key IN ('billing.view', 'billing.manage');

UPDATE products SET status = 'published' WHERE status = 'paused';
ALTER TABLE products DROP COLUMN IF EXISTS paused_at;
ALTER TABLE products DROP CONSTRAINT products_status_check;
ALTER TABLE products ADD CONSTRAINT products_status_check
  CHECK (status IN ('draft', 'pending_review', 'published', 'rejected', 'archived', 'removed', 'suspended'));

DROP TRIGGER IF EXISTS vendors_start_trial ON vendors;
DROP FUNCTION IF EXISTS start_vendor_trial();
DROP TABLE IF EXISTS vendor_extra_spaces;
DROP TABLE IF EXISTS vendor_plan_periods;
DROP TABLE IF EXISTS billing_payments;

DELETE FROM platform_config WHERE key IN ('billing.extra_space_price', 'billing.extra_space_days', 'billing.boost_price_3_days', 'billing.boost_price_7_days');
DELETE FROM plans WHERE code IN ('trial', 'growth', 'business');
