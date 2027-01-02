import type { Pool, PoolClient } from 'pg'

/**
 * Links between Google accounts and SiMBBiZ accounts (DEC-0078), stored in
 * auth_identities (migration 0024). A Google account is linked to one
 * SiMBBiZ account and a SiMBBiZ account to one Google account.
 */
export interface GoogleRepository {
  findLinkedUser(subject: string): Promise<{ identityId: string; userId: string } | null>
  touchIdentity(identityId: string): Promise<void>
  /**
   * Links a Google account to an existing account. If that account's email
   * was never verified, whoever set its password may not own the address: the
   * password is removed and every session ends, so only the Google owner keeps
   * access (they can set a password again with "Forgot password?"). The email
   * counts as verified from now on. `linked` is false when the account already
   * has a different Google account.
   */
  linkToExisting(input: { userId: string; subject: string; email: string }): Promise<{ linked: boolean; passwordRemoved: boolean }>
  /** Creates an account that signs in with Google (no password until the owner sets one). */
  createGoogleAccount(input: { email: string; displayName: string; locale: 'en' | 'fr'; subject: string }): Promise<string>
}

export function createGoogleRepository(pool: Pick<Pool, 'query' | 'connect'>): GoogleRepository {
  async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  /** A deleted account's old link must not block the Google account. */
  async function dropLinksOfDeletedAccounts(client: PoolClient, subject: string) {
    await client.query(
      `DELETE FROM auth_identities i USING users u
        WHERE i.user_id = u.id AND u.deleted_at IS NOT NULL AND i.provider = 'google' AND i.provider_subject = $1`,
      [subject],
    )
  }

  return {
    async findLinkedUser(subject) {
      const result = await pool.query<{ identity_id: string; user_id: string }>(
        `SELECT i.id AS identity_id, i.user_id
           FROM auth_identities i JOIN users u ON u.id = i.user_id
          WHERE i.provider = 'google' AND i.provider_subject = $1 AND u.deleted_at IS NULL`,
        [subject],
      )
      const row = result.rows[0]
      return row === undefined ? null : { identityId: row.identity_id, userId: row.user_id }
    },

    async touchIdentity(identityId) {
      await pool.query('UPDATE auth_identities SET last_used_at = now() WHERE id = $1', [identityId])
    },

    async linkToExisting({ userId, subject, email }) {
      return withTransaction(async (client) => {
        await dropLinksOfDeletedAccounts(client, subject)
        const inserted = await client.query(
          `INSERT INTO auth_identities (user_id, provider, provider_subject, email_at_link, last_used_at)
           VALUES ($1, 'google', $2, $3, now())
           ON CONFLICT DO NOTHING`,
          [userId, subject, email],
        )
        if (inserted.rowCount !== 1) return { linked: false, passwordRemoved: false }
        const credential = await client.query<{ email_verified: boolean; has_password: boolean }>(
          'SELECT email_verified, password_hash IS NOT NULL AS has_password FROM auth_credentials WHERE user_id = $1 FOR UPDATE',
          [userId],
        )
        const row = credential.rows[0]
        if (row === undefined) {
          await client.query(
            `INSERT INTO auth_credentials (user_id, password_hash, email_verified, email_verified_at) VALUES ($1, NULL, true, now())`,
            [userId],
          )
          return { linked: true, passwordRemoved: false }
        }
        if (row.email_verified) return { linked: true, passwordRemoved: false }
        await client.query(
          `UPDATE auth_credentials
              SET password_hash = NULL, email_verified = true, email_verified_at = now(),
                  failed_login_attempts = 0, locked_until = NULL, updated_at = now()
            WHERE user_id = $1`,
          [userId],
        )
        if (!row.has_password) return { linked: true, passwordRemoved: false }
        await client.query('UPDATE users SET auth_epoch = auth_epoch + 1, updated_at = now() WHERE id = $1', [userId])
        await client.query('UPDATE refresh_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId])
        return { linked: true, passwordRemoved: true }
      })
    },

    async createGoogleAccount({ email, displayName, locale, subject }) {
      return withTransaction(async (client) => {
        await dropLinksOfDeletedAccounts(client, subject)
        const user = await client.query<{ id: string }>(
          'INSERT INTO users (email, display_name, locale) VALUES ($1, $2, $3) RETURNING id',
          [email, displayName, locale],
        )
        const userId = user.rows[0]?.id
        if (userId === undefined) throw new Error('user insert returned no id')
        await client.query('INSERT INTO user_profiles (user_id) VALUES ($1)', [userId])
        await client.query(
          'INSERT INTO auth_credentials (user_id, password_hash, email_verified, email_verified_at) VALUES ($1, NULL, true, now())',
          [userId],
        )
        await client.query(`INSERT INTO user_roles (user_id, role_key, granted_by) VALUES ($1, 'user', $1)`, [userId])
        await client.query(
          `INSERT INTO auth_identities (user_id, provider, provider_subject, email_at_link, last_used_at)
           VALUES ($1, 'google', $2, $3, now())`,
          [userId, subject, email],
        )
        return userId
      })
    },
  }
}
