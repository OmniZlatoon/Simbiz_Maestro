import type { Pool } from 'pg'
import { DAY_MS } from '../../platform/billing/plans.ts'
import type { AppConfig } from '../../platform/config/config.ts'
import { createFapshiClient } from '../../platform/payments/fapshi.ts'
import { createBillingRepository, type BillingRepository, type ReminderCandidate } from './billing.repository.ts'
import { createBillingService, type BillingService } from './billing.service.ts'

/**
 * Billing upkeep (DEC-0067), every minute on a server, or from the cron
 * endpoint on serverless hosts:
 * 1. Asks Fapshi about open payments (webhooks are not retried), so a paid
 *    plan starts even when the vendor closes the tab before returning.
 * 2. Pauses or restores products so each covered vendor fits its allowance
 *    (queued periods begin and extra spaces end on their own).
 * 3. In-app reminders 7, 3 and 1 days before cover ends, and once when it
 *    has ended. Each is sent once per ending date.
 */

export interface BillingMaintenanceResult {
  checked: number
  paused: number
  restored: number
  reminders: number
}

function bucketFor(endsAt: Date, now: number): 7 | 3 | 1 | null {
  const left = (endsAt.getTime() - now) / DAY_MS
  if (left <= 0) return null
  if (left <= 1) return 1
  if (left <= 3) return 3
  if (left <= 7) return 7
  return null
}

function dayWord(days: number, locale: 'en' | 'fr'): string {
  if (locale === 'fr') return days === 1 ? '1 jour' : `${days} jours`
  return days === 1 ? '1 day' : `${days} days`
}

async function sendReminder(repository: BillingRepository, candidate: ReminderCandidate, bucket: 7 | 3 | 1): Promise<void> {
  const trial = candidate.plan_code === 'trial'
  await repository.notify({
    userId: candidate.user_id,
    type: 'billing.plan_ending',
    title: trial
      ? { en: `Your free trial ends in ${dayWord(bucket, 'en')}`, fr: `Votre essai gratuit se termine dans ${dayWord(bucket, 'fr')}` }
      : { en: `Your plan ends in ${dayWord(bucket, 'en')}`, fr: `Votre forfait se termine dans ${dayWord(bucket, 'fr')}` },
    body: {
      en: 'Choose or renew a plan to keep your store, products and reels visible. Nothing is deleted if it ends.',
      fr: 'Choisissez ou renouvelez un forfait pour garder votre boutique, vos produits et vos reels visibles. Rien n\u2019est supprimé à la fin.',
    },
    link: '/vendor/plan',
    dedupeSeed: `${candidate.vendor_id}:${candidate.ends_at.toISOString()}:${bucket}`,
    dedupeDay: 'once',
  })
}

async function sendLapsed(repository: BillingRepository, candidate: ReminderCandidate): Promise<void> {
  const trial = candidate.plan_code === 'trial'
  await repository.notify({
    userId: candidate.user_id,
    type: 'billing.plan_ended',
    title: trial
      ? { en: 'Your free trial has ended', fr: 'Votre essai gratuit est terminé' }
      : { en: 'Your plan has ended', fr: 'Votre forfait est terminé' },
    body: {
      en: 'Your store is hidden from shoppers until you choose a plan. Your products, posts and reels are kept safe.',
      fr: 'Votre boutique est masquée jusqu\u2019au choix d\u2019un forfait. Vos produits, publications et reels sont conservés.',
    },
    link: '/vendor/plan',
    dedupeSeed: `${candidate.vendor_id}:${candidate.ends_at.toISOString()}`,
    dedupeDay: 'once',
  })
}

export async function runBillingMaintenance(
  repository: BillingRepository,
  service: BillingService,
): Promise<BillingMaintenanceResult> {
  let checked = 0
  for (const payment of await repository.openPaymentsToCheck(20)) {
    await service.refresh(payment, { force: true })
    checked += 1
  }
  const sync = await repository.syncAllowances()
  let reminders = 0
  const now = Date.now()
  for (const candidate of await repository.reminderCandidates()) {
    const bucket = bucketFor(candidate.ends_at, now)
    if (bucket === null) continue
    await sendReminder(repository, candidate, bucket)
    reminders += 1
  }
  for (const candidate of await repository.lapsedCandidates()) {
    await sendLapsed(repository, candidate)
    await repository.auditLapse(candidate)
    reminders += 1
  }
  return { checked, paused: sync.paused, restored: sync.restored, reminders }
}

export function createBillingMaintenance(pool: Pick<Pool, 'query' | 'connect'>, config: AppConfig) {
  const repository = createBillingRepository(pool)
  const fapshi = config.fapshi !== undefined ? createFapshiClient(config.fapshi) : null
  const service = createBillingService({ repository, fapshi })
  return () => runBillingMaintenance(repository, service)
}

export interface BillingJobHandle {
  stop(): void
}

export function startBillingJob(
  pool: Pick<Pool, 'query' | 'connect'>,
  config: AppConfig,
  options: { intervalMs?: number } = {},
): BillingJobHandle {
  const run = createBillingMaintenance(pool, config)
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    run()
      .then((result) => {
        if (result.checked + result.paused + result.restored + result.reminders > 0) {
          console.log(JSON.stringify({ event: 'billing_maintenance', ...result }))
        }
      })
      .catch((error: unknown) => {
        console.error(JSON.stringify({
          event: 'billing_job_failed',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        }))
      })
      .finally(() => { running = false })
  }, options.intervalMs ?? 60_000)
  timer.unref()
  return { stop: () => clearInterval(timer) }
}
