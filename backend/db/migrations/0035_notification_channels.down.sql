-- Reverts 0035_notification_channels. Notifications muted in the app but kept
-- for email (in_app = false) are removed, as the old list would show them.
DROP INDEX IF EXISTS notifications_user_list_idx;
DROP INDEX IF EXISTS notifications_email_pending_idx;
DELETE FROM notifications WHERE in_app = false;
ALTER TABLE notifications DROP COLUMN emailed_at;
ALTER TABLE notifications DROP CONSTRAINT notifications_email_state_check;
ALTER TABLE notifications DROP COLUMN email_state;
ALTER TABLE notifications DROP COLUMN in_app;
