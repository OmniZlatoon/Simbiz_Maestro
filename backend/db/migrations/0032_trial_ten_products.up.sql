-- 0032_trial_ten_products: the free trial gives 10 product spaces, the
-- Starter value of the Monetization Plan, which is the leading document
-- (DEC-0064). Product owner, 2027-01-02: "the trials gives 10 products and
-- not 50 as stipulated in the Monetization document" (DEC-0068). Reel limits
-- were already the Starter ones (30 seconds, 8 a month).
--
-- Published products above the new allowance are paused by the billing job
-- (oldest published stay live) and return when the vendor pays or frees
-- spaces; nothing is deleted.
UPDATE plans
SET config = jsonb_set(config, '{product_spaces}', '10'::jsonb), updated_at = now()
WHERE code = 'trial';
