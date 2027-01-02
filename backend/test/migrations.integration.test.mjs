import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { createDatabasePool } from '../dist/platform/database/pool.js'
import { runMigrations } from '../dist/platform/database/migrations/migrate.js'

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repositoryMigrationsDirectory = path.join(backendRoot, 'db', 'migrations')

// Core pilot tables that must exist after the T3 migration set is applied.
const EXPECTED_TABLES = [
  'legal_documents',
  'legal_document_versions',
  'billing_payments',
  'vendor_plan_periods',
  'vendor_extra_spaces',
  'users',
  'user_profiles',
  'auth_credentials',
  'refresh_sessions',
  'permissions',
  'roles',
  'role_permissions',
  'user_roles',
  'user_permissions',
  'audit_log',
  'vendors',
  'stores',
  'categories',
  'category_attribute_definitions',
  'products',
  'product_variants',
  'product_media',
  'media_assets',
  'follows',
  'likes',
  'saves',
  'comments',
  'product_reviews',
  'store_reviews',
  'contact_clicks',
  'inquiries',
  'reports',
  'moderation_cases',
  'notifications',
  'support_tickets',
  'events',
  'daily_discovery_metrics',
  'plans',
  'entitlements',
  'vendor_entitlements',
  'platform_config',
]

test('applied schema contains all pilot tables and seeded configuration', async (t) => {
  const pool = createDatabasePool(resolveDatabaseUrl())
  try {
    await pool.query('SELECT 1')
  } catch {
    await pool.end()
    t.skip('development database is not reachable')
    return
  }

  try {
    const status = await runMigrations(pool, { migrationsDirectory: repositoryMigrationsDirectory })
    assert.ok(status.pending.length === 0, `pending migrations: ${status.pending.join(', ')}`)

    const tables = await pool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1)`,
      [EXPECTED_TABLES],
    )
    const found = new Set(tables.rows.map((row) => row.table_name))
    const missing = EXPECTED_TABLES.filter((name) => !found.has(name))
    assert.deepEqual(missing, [], `missing tables: ${missing.join(', ')}`)

    // Pilot configuration seeds must be present (DEC-0006/DEC-0017).
    const config = await pool.query(
      "SELECT key, value FROM platform_config WHERE key IN ('platform.default_currency', 'catalogue.free_listing_limit')",
    )
    assert.equal(config.rows.length, 2)
    const byKey = new Map(config.rows.map((row) => [row.key, row.value]))
    assert.equal(byKey.get('platform.default_currency'), 'XAF')
    assert.equal(byKey.get('catalogue.free_listing_limit'), 25)

    // Store plans (DEC-0067): the trial, Growth and Business are seeded.
    const plans = await pool.query("SELECT code, config FROM plans WHERE code IN ('trial', 'growth', 'business') ORDER BY code")
    assert.deepEqual(plans.rows.map((row) => row.code), ['business', 'growth', 'trial'])
    // 0032: the trial gives the Monetization Plan's Starter 10 product spaces (DEC-0068).
    assert.equal(plans.rows.find((row) => row.code === 'trial').config.product_spaces, 10)

    // 0033: the store plan terms are a system document (DEC-0071), seeded as a draft.
    const terms = await pool.query(
      `SELECT d.is_system, count(v.*)::int AS versions FROM legal_documents d JOIN legal_document_versions v ON v.document_id = d.id
       WHERE d.slug = 'store-plans' GROUP BY d.is_system`,
    )
    assert.equal(terms.rows[0].is_system, true)
    assert.ok(terms.rows[0].versions >= 1)

    // Reference roles must be seeded for permission-based authorization (DEC-0015).
    const roles = await pool.query('SELECT key FROM roles ORDER BY key')
    assert.deepEqual(
      roles.rows.map((row) => row.key),
      ['admin', 'ambassador', 'moderator', 'super_admin', 'support', 'user', 'vendor'],
    )

    // audit_log must reject mutation (append-only). A probe row is inserted to
    // give the row-level triggers something to fire on; it cannot be removed by
    // design and remains as harmless 'smoke_test' data in the dev database.
    const probe = await pool.query(
      "INSERT INTO audit_log (actor_user_id, action, target_type) VALUES (NULL, 'smoke', 'smoke_test') RETURNING id",
    )
    await assert.rejects(
      pool.query('UPDATE audit_log SET action = $1 WHERE id = $2', ['tampered', probe.rows[0].id]),
      /append-only/,
    )
    await assert.rejects(
      pool.query('DELETE FROM audit_log WHERE id = $1', [probe.rows[0].id]),
      /append-only/,
    )
    // Cleanup of the probe row is intentionally impossible (append-only); the row
    // is harmless test data with target_type 'smoke_test'.
  } finally {
    await pool.end()
  }
})
