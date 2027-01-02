-- Revert 0029_discovery_reels.
DELETE FROM platform_config WHERE key IN ('discovery.interest_share', 'retention.reel_views_days');
DROP INDEX IF EXISTS reel_views_last_viewed_idx;
DROP INDEX IF EXISTS reel_views_post_idx;
DROP INDEX IF EXISTS reel_views_user_post_unique;
DROP TABLE IF EXISTS reel_views;
