-- Reverts the permission and the column default. Media approved and stores
-- opened by the up migration stay as they are: which ones changed is not kept.
DELETE FROM role_permissions WHERE role_key = 'admin' AND permission_key = 'admin.stores_manage';

UPDATE permissions
   SET description = 'List every store and approve, suspend, close or reopen stores'
 WHERE key = 'admin.stores_manage';

UPDATE permissions
   SET description = 'Approve or reject uploaded media assets (moderation gate before catalogue attach)'
 WHERE key = 'media.moderate';

ALTER TABLE media_assets ALTER COLUMN status SET DEFAULT 'pending';
