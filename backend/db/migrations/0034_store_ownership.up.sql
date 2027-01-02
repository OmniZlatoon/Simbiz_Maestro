-- 0034_store_ownership: media is public without review, and a store on a
-- paid plan belongs to its owner (DEC-0072).
--
-- * Uploads no longer wait for staff approval: the column default becomes
--   'approved' and files still waiting are approved now. Staff may remove
--   media afterwards, except for stores on a paid plan (checked in the API).
-- * Admins (not only Super Admins) get admin.stores_manage, so they can review
--   stores in their trial and suspend any store. Closing a store stays with
--   Super Admins; closing one on a paid plan also needs a reason and an
--   authenticator code (checked in the API).
-- * Stores still waiting for review whose vendor is on a paid plan open now,
--   as they would at payment time from now on.

ALTER TABLE media_assets ALTER COLUMN status SET DEFAULT 'approved';

UPDATE media_assets SET status = 'approved' WHERE status = 'pending';

UPDATE permissions
   SET description = 'List every store; review stores in their trial and suspend or reopen stores (closing: Super Admin only)'
 WHERE key = 'admin.stores_manage';

UPDATE permissions
   SET description = 'Remove uploaded media after it is published (not media of stores on a paid plan)'
 WHERE key = 'media.moderate';

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('admin', 'admin.stores_manage')
ON CONFLICT DO NOTHING;

UPDATE stores s
   SET status = 'active', status_reason = NULL, updated_at = now()
 WHERE s.status = 'pending'
   AND s.deleted_at IS NULL
   AND EXISTS (
     SELECT 1 FROM vendor_plan_periods p
      WHERE p.vendor_id = s.vendor_id
        AND p.billing <> 'trial'
        AND p.cancelled_at IS NULL
        AND p.starts_at <= now()
        AND p.ends_at > now()
   );
