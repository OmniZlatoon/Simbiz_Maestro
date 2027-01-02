/**
 * Public visibility rule for store plans (DEC-0067): a vendor's stores,
 * products, posts and reels are public only while a plan period covers now.
 * Public queries add this next to their `v.status = 'active'` check, so a
 * store disappears the minute its trial or paid plan ends and comes back the
 * minute a payment is confirmed. Nothing is deleted.
 *
 * `vendorIdSql` is trusted SQL naming the vendor id column (e.g. `v.id`);
 * never pass user input.
 */
export function vendorCoveredSql(vendorIdSql: string): string {
  return `EXISTS (SELECT 1 FROM vendor_plan_periods vpp
    WHERE vpp.vendor_id = ${vendorIdSql} AND vpp.cancelled_at IS NULL
      AND vpp.starts_at <= now() AND vpp.ends_at > now())`
}
