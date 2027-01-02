-- 0033_legal_documents: terms and policies edited by staff in the admin portal
-- and shown on the web app (DEC-0071).
--
-- legal_documents: one row per document (store plan terms, a privacy policy,
-- ...). slug is its address on the web app (/legal/<slug>). A system document
-- is needed by the platform itself (the store plan terms, accepted at every
-- checkout): its slug is fixed and it cannot be hidden or deleted.
-- archived_at hides a document from the web app; its history is kept.
--
-- legal_document_versions: every version of a document. At most one draft
-- (being written) and one published (approved, shown on the web app) at a
-- time; publishing a draft retires the version it replaces. Published and
-- retired versions are never changed or deleted, because vendors accepted
-- them (billing_payments.details.terms_version).
-- sections: [{ "heading": text, "body": text }]. The body is plain text:
-- blank lines separate paragraphs, lines starting with "- " make a list,
-- **bold** is allowed, and {{tokens}} are filled with live plan values on the
-- web app (see frontend/src/features/legal/legal-text.tsx).
CREATE TABLE legal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60),
  audience text NOT NULL CHECK (audience IN ('everyone', 'vendors', 'shoppers')),
  is_system boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE legal_document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES legal_documents (id) ON DELETE CASCADE,
  number integer NOT NULL CHECK (number > 0),
  status text NOT NULL CHECK (status IN ('draft', 'published', 'retired')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  summary text CHECK (summary IS NULL OR char_length(summary) <= 600),
  sections jsonb NOT NULL CHECK (jsonb_typeof(sections) = 'array'),
  change_note text CHECK (change_note IS NULL OR char_length(change_note) <= 300),
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  published_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  retired_at timestamptz,
  UNIQUE (document_id, number),
  CONSTRAINT legal_versions_published_at CHECK (status = 'draft' OR published_at IS NOT NULL)
);

CREATE UNIQUE INDEX legal_versions_one_draft ON legal_document_versions (document_id) WHERE status = 'draft';
CREATE UNIQUE INDEX legal_versions_one_published ON legal_document_versions (document_id) WHERE status = 'published';

INSERT INTO permissions (key, description) VALUES
  ('legal.manage', 'Write, approve, hide and delete the terms and policies shown on the web app')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('admin',       'legal.manage'),
  ('super_admin', 'legal.manage')
ON CONFLICT DO NOTHING;

-- The store plan terms written with DEC-0067, still a draft awaiting approval.
-- Live values come from the plans through {{tokens}}.
WITH doc AS (
  INSERT INTO legal_documents (slug, audience, is_system)
  VALUES ('store-plans', 'vendors', true)
  RETURNING id
)
INSERT INTO legal_document_versions (document_id, number, status, title, summary, sections, change_note, created_at, updated_at)
SELECT doc.id, 1, 'draft', 'Store plan terms',
  'These terms cover what vendors pay SiMBBiZ for their stores. SiMBBiZ does not take payments from shoppers: buyers and vendors arrange payment and delivery directly.',
  $sections$[
    {"heading": "In short", "body": "{{plan_highlights}}"},
    {"heading": "1. Plans and prices", "body": "{{plans_table}}\n\nPrices are in FCFA (XAF) and include everything SiMBBiZ charges; your Mobile Money operator may apply its own fees. A month means 30 days and a week means 7 days, counted from when the period starts. Prices can change for future payments; a period you have paid for is never charged again."},
    {"heading": "2. The free trial", "body": "Every vendor account gets one free trial of {{trial_days}} days, counted from when the vendor account was created, including for accounts created before plans existed. During the trial you can list up to {{trial_products}} products and share posts, statuses and reels within the trial limits. No payment details are needed. You can choose a paid plan at any time during the trial; the trial days you have left are added to the end of your first paid period."},
    {"heading": "3. When a trial or plan ends", "body": "Plans do not renew by themselves and nothing is charged without your action. We remind you in the app 7, 3 and 1 days before your cover ends. If it ends without a new payment, all your stores, products, posts and reels are hidden from shoppers, search and feeds. Nothing is deleted: you can still sign in, edit your store and products and see your history. Adding new products or posts waits until you choose a plan. Everything becomes visible again as soon as a payment is confirmed."},
    {"heading": "4. Changing plans", "body": "Moving up to a higher plan starts at once; the value you have not used on your current plan is turned into extra days on the new one. Renewing, or moving to a lower plan, starts when your current cover ends. One plan covers the vendor account and all its stores."},
    {"heading": "5. Product spaces and pausing", "body": "Product spaces count every product you keep, published or not. When a plan has fewer spaces than your published products, the most recently published products are paused: they are hidden, not deleted. They come back by themselves, oldest first, when space frees up because you unpublish products, upgrade or add extra spaces. Extra spaces cost {{extra_space_price}} each, last {{extra_space_days}} days and count only while a Growth or Business plan is active."},
    {"heading": "6. Boosts", "body": "A boost shows one of your public products, stores or reels in the Sponsored places of the feeds for 3 days ({{boost_price_3_days}}) or 7 days ({{boost_price_7_days}}). While the boost runs, the item is labelled “Sponsored” wherever it appears. A boost you paid for cannot be changed or ended by SiMBBiZ staff. While the boosted item or your store is hidden, the boost is not shown and its end date does not move."},
    {"heading": "7. Paying", "body": "Payments go through Fapshi, our payment provider, with MTN Mobile Money or Orange Money. SiMBBiZ never sees your PIN. A payment counts only once SiMBBiZ has confirmed it with Fapshi; if a payment fails or expires, nothing is applied. If money leaves your account and the purchase does not appear within an hour, contact us with the payment reference shown in Plan & billing."},
    {"heading": "8. Refunds", "body": "Periods, extra spaces and boosts start when the payment is confirmed and are not refunded once started, except where the law requires it or when SiMBBiZ charged you in error. A store suspended for breaking the marketplace rules does not get its plan time back."}
  ]$sections$::jsonb,
  'First version, written with the store plans (DEC-0067).',
  timestamptz '2027-01-02 00:00:00+00', timestamptz '2027-01-02 00:00:00+00'
FROM doc;
