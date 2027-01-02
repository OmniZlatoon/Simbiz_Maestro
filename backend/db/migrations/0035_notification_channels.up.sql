-- 0035_notification_channels (DEC-0075): notifications by app and by email.
--
-- in_app      false when the person muted this type in the app but still
--             gets it by email; the Notifications page lists in_app rows only.
-- email_state pending (the notification email job sends it), sent, skipped
--             (email off for this person or type, or too old when the job
--             reached it) or failed. Rows written before this migration are
--             skipped: turning emails on never mails old notifications.
-- emailed_at  when the email was handed to the provider.

ALTER TABLE notifications ADD COLUMN in_app boolean NOT NULL DEFAULT true;
ALTER TABLE notifications ADD COLUMN email_state text;
UPDATE notifications SET email_state = 'skipped';
ALTER TABLE notifications ALTER COLUMN email_state SET DEFAULT 'pending';
ALTER TABLE notifications ALTER COLUMN email_state SET NOT NULL;
ALTER TABLE notifications ADD CONSTRAINT notifications_email_state_check
  CHECK (email_state IN ('pending', 'sent', 'skipped', 'failed'));
ALTER TABLE notifications ADD COLUMN emailed_at timestamptz;

-- The email job reads the pending queue oldest first.
CREATE INDEX notifications_email_pending_idx ON notifications (created_at) WHERE email_state = 'pending';
-- The Notifications page: one person's in-app list, newest first.
CREATE INDEX notifications_user_list_idx ON notifications (user_id, created_at DESC, id DESC) WHERE in_app;
