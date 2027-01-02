-- Revert 0032_trial_ten_products: back to the 50 spaces of migration 0031.
UPDATE plans
SET config = jsonb_set(config, '{product_spaces}', '50'::jsonb), updated_at = now()
WHERE code = 'trial';
