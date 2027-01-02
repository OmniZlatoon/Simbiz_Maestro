// Applies pending database migrations during the Vercel build of the API
// (DEC-0079), so a production deploy migrates its database before the new code
// goes live. Runs after `npm run build` and uses the compiled runner in dist/.
//
// - Only for production deployments (VERCEL_ENV=production). Preview builds of
//   unmerged branches never touch the database.
// - AUTO_MIGRATE=false switches it off.
// - Uses the direct (unpooled) connection when Vercel/Neon provide one.
// - A failed migration fails the build, so the previous deployment stays live.
//   Each migration runs in its own transaction; earlier ones stay applied.
// Never prints the connection string.

import { defaultMigrationsDirectory, getMigrationStatus, runMigrations } from '../dist/platform/database/migrations/migrate.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'

function log(event, fields = {}) {
  console.log(JSON.stringify({ event, ...fields }))
}

const vercelEnv = process.env.VERCEL_ENV
if (vercelEnv !== 'production') {
  log('deploy_migrate_skipped', { reason: vercelEnv === undefined ? 'not a Vercel build' : `VERCEL_ENV=${vercelEnv}` })
  process.exit(0)
}
if ((process.env.AUTO_MIGRATE ?? '').trim().toLowerCase() === 'false') {
  log('deploy_migrate_skipped', { reason: 'AUTO_MIGRATE=false' })
  process.exit(0)
}

const url = [process.env.DATABASE_URL_UNPOOLED, process.env.POSTGRES_URL_NON_POOLING, process.env.DATABASE_URL]
  .find((value) => typeof value === 'string' && value.trim() !== '')
if (url === undefined) {
  console.error(JSON.stringify({ event: 'deploy_migrate_failed', message: 'No DATABASE_URL_UNPOOLED, POSTGRES_URL_NON_POOLING or DATABASE_URL in the production environment.' }))
  process.exit(1)
}

const pool = createDatabasePool(url.trim())
try {
  const before = await getMigrationStatus(pool, defaultMigrationsDirectory())
  log('deploy_migrate_status', { applied: before.applied.length, pending: before.pending })
  if (before.pending.length > 0) {
    await runMigrations(pool, { direction: 'up' })
  }
  const after = await getMigrationStatus(pool, defaultMigrationsDirectory())
  log('deploy_migrate_complete', { applied: after.applied.length, pending: after.pending.length })
} catch (error) {
  console.error(JSON.stringify({
    event: 'deploy_migrate_failed',
    errorType: error instanceof Error ? error.name : 'UnknownError',
    message: error instanceof Error ? error.message : 'Unknown error.',
  }))
  process.exitCode = 1
} finally {
  await pool.end()
}
