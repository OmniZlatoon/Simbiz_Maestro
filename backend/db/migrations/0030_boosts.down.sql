-- Revert 0030_boosts.
DELETE FROM platform_config WHERE key = 'discovery.sponsored_every';
DELETE FROM role_permissions WHERE permission_key = 'boosts.manage';
DELETE FROM permissions WHERE key = 'boosts.manage';
DROP INDEX IF EXISTS boosts_store_idx;
DROP INDEX IF EXISTS boosts_target_idx;
DROP INDEX IF EXISTS boosts_period_idx;
DROP TABLE IF EXISTS boosts;
