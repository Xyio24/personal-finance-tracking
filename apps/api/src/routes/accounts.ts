import {
  accountInputSchema,
  accountUpdateSchema,
  balanceAdjustment,
  balanceAdjustmentSchema,
  MAX_AMOUNT,
} from '@finance/shared'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { db } from '../db/client'
import { accounts, transactions } from '../db/schema'
import { toAccount, toTransaction } from '../lib/dto'
import { apiError, idParam, validate } from '../lib/validate'
import { type AuthEnv, requireAuth } from '../middleware/auth'
import { findAccount, isAccountUsed, listAccounts } from '../services/accounts'
import { unrecordedCategoryId } from '../services/categories'

export const accountRoutes = new Hono<AuthEnv>()

accountRoutes.use(requireAuth)

accountRoutes.get('/', async (c) => c.json(await listAccounts(c.get('user').id)))

accountRoutes.post('/', validate('json', accountInputSchema), async (c) => {
  const [row] = await db
    .insert(accounts)
    .values({ ...c.req.valid('json'), userId: c.get('user').id })
    .returning()
  if (!row) throw new Error('Account insert returned no row')
  return c.json(toAccount(row, row.initialBalance), 201)
})

accountRoutes.patch('/:id', idParam, validate('json', accountUpdateSchema), async (c) => {
  const userId = c.get('user').id
  const { id } = c.req.valid('param')
  const { archived, ...fields } = c.req.valid('json')

  const [row] = await db
    .update(accounts)
    .set({
      ...fields,
      ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }),
      updatedAt: new Date(),
    })
    .where(and(eq(accounts.id, id), eq(accounts.userId, userId)))
    .returning({ id: accounts.id })
  if (!row) return apiError(c, 'not_found', 404)

  return c.json(await findAccount(userId, id))
})

/** Only unused accounts can be deleted; used ones are archived so history stays intact. */
accountRoutes.delete('/:id', idParam, async (c) => {
  const userId = c.get('user').id
  const { id } = c.req.valid('param')

  if (await isAccountUsed(userId, id)) return apiError(c, 'in_use', 409)

  const [row] = await db
    .delete(accounts)
    .where(and(eq(accounts.id, id), eq(accounts.userId, userId)))
    .returning({ id: accounts.id })
  if (!row) return apiError(c, 'not_found', 404)

  return c.body(null, 204)
})

/**
 * "Sesuaikan saldo": the wallet really holds `balance`. Records the difference from the
 * computed balance as one ordinary transaction (so it can be edited, deleted or undone like
 * any other): income/expense in "Tak tercatat" for money that moved unnoticed, or a correction
 * that reports ignore.
 */
accountRoutes.post(
  '/:id/adjustments',
  idParam,
  validate('json', balanceAdjustmentSchema),
  async (c) => {
    const userId = c.get('user').id
    const { id } = c.req.valid('param')
    const { balance, mode, date, note } = c.req.valid('json')

    const account = await findAccount(userId, id)
    if (!account) return apiError(c, 'not_found', 404)
    if (account.archived) return apiError(c, 'archived_account', 400)

    const move = balanceAdjustment(account.balance, balance, mode)
    if (!move) return apiError(c, 'no_difference', 400)
    if (move.amount > MAX_AMOUNT) return apiError(c, 'adjustment_too_large', 400)

    const categoryId =
      move.type === 'income' || move.type === 'expense'
        ? await unrecordedCategoryId(userId, move.type)
        : null
    const [row] = await db
      .insert(transactions)
      .values({ ...move, userId, accountId: id, categoryId, date, note: note || null })
      .returning()
    if (!row) throw new Error('Adjustment insert returned no row')
    return c.json(toTransaction(row), 201)
  },
)
