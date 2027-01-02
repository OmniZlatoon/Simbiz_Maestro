import { waitUntil } from '@vercel/functions'

/**
 * Work that runs after the response is sent (emails, best-effort cleanup,
 * analytics). On Vercel a function is frozen as soon as it answers, so an
 * unawaited promise may never finish there: that is why reset-code emails
 * were sent from localhost but not from production. waitUntil keeps the
 * function alive until the task settles. Outside Vercel it does nothing and
 * the task simply runs, as before.
 *
 * Call it while handling the request, so Vercel's request context is in
 * scope. The task never rejects out of here; a failure is logged with the
 * label, so callers that want their own log line should catch first.
 */
export function afterResponse(label: string, task: Promise<unknown>): void {
  const settled = task.then(
    () => undefined,
    (error: unknown) => {
      console.error(JSON.stringify({
        event: 'after_response_failed',
        task: label,
        errorType: error instanceof Error ? error.name : 'UnknownError',
        // Provider errors (e.g. Brevo) carry an HTTP status and a code; no secrets.
        status: (error as { status?: unknown } | null)?.status ?? null,
        code: (error as { code?: unknown } | null)?.code ?? null,
      }))
    },
  )
  try {
    waitUntil(settled)
  } catch {
    // No request context: the task still runs; nothing to extend.
  }
}
