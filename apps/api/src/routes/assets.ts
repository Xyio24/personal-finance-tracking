import {
  type AssetType,
  assetInputSchema,
  assetUpdateSchema,
  isPurchaseComplete,
} from '@finance/shared'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { db } from '../db/client'
import { assets, transactions } from '../db/schema'
import { apiError, idParam, validate } from '../lib/validate'
import { type AuthEnv, requireAuth } from '../middleware/auth'
import { checkNewWallet } from '../services/accounts'
import { findAsset, listAssets } from '../services/assets'

/**
 * Assets ("aset"). An asset and the transactions that moved money for it (its purchase out of
 * a wallet, its sale into one) are always written together; /api/transactions refuses to change
 * those moves on their own.
 */

export const assetRoutes = new Hono<AuthEnv>()

assetRoutes.use(requireAuth)

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Move = { accountId: string; amount: number; date: string }

/** Keeps an asset's purchase or sale move as given: removed (null), updated or created. */
async function syncMove(
  tx: Tx,
  userId: string,
  assetId: string,
  type: AssetType,
  move: Move | null,
) {
  const isMove = and(
    eq(transactions.userId, userId),
    eq(transactions.assetId, assetId),
    eq(transactions.type, type),
  )
  if (!move) {
    await tx.delete(transactions).where(isMove)
    return
  }
  const [updated] = await tx
    .update(transactions)
    .set({ ...move, updatedAt: new Date() })
    .where(isMove)
    .returning({ id: transactions.id })
  if (!updated) await tx.insert(transactions).values({ ...move, type, userId, assetId })
}

assetRoutes.get('/', async (c) => c.json(await listAssets(c.get('user').id)))

assetRoutes.post('/', validate('json', assetInputSchema), async (c) => {
  const userId = c.get('user').id
  const { accountId, note, ...fields } = c.req.valid('json')

  const walletError = accountId && (await checkNewWallet(userId, accountId))
  if (walletError) return apiError(c, walletError, 400)

  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(assets)
      .values({ ...fields, note: note || null, userId })
      .returning({ id: assets.id })
    if (!row) throw new Error('Asset insert returned no row')
    // The schema made sure a wallet comes with a price and a date.
    if (accountId && fields.purchasePrice && fields.purchaseDate) {
      await syncMove(tx, userId, row.id, 'asset_buy', {
        accountId,
        amount: fields.purchasePrice,
        date: fields.purchaseDate,
      })
    }
    return row.id
  })

  return c.json(await findAsset(userId, id), 201)
})

/**
 * Corrects an asset, updates its value, or records ("release") or undoes (release: null) its
 * sale. The purchase and sale moves follow their wallet, amount and date.
 */
assetRoutes.patch('/:id', idParam, validate('json', assetUpdateSchema), async (c) => {
  const userId = c.get('user').id
  const { id } = c.req.valid('param')
  const { accountId, note, release, ...fields } = c.req.valid('json')

  const existing = await findAsset(userId, id)
  if (!existing) return apiError(c, 'not_found', 404)

  const purchase = {
    accountId: accountId === undefined ? existing.accountId : accountId,
    purchasePrice:
      fields.purchasePrice === undefined ? existing.purchasePrice : fields.purchasePrice,
    purchaseDate: fields.purchaseDate === undefined ? existing.purchaseDate : fields.purchaseDate,
  }
  if (!isPurchaseComplete(purchase)) return apiError(c, 'asset_purchase_missing', 400)
  // Newly picked wallets must be active; ones already used may stay even if archived since.
  for (const [wallet, current] of [
    [accountId, existing.accountId],
    [release?.accountId, existing.release?.accountId],
  ]) {
    if (!wallet || wallet === current) continue
    const walletError = await checkNewWallet(userId, wallet)
    if (walletError) return apiError(c, walletError, 400)
  }

  await db.transaction(async (tx) => {
    await tx
      .update(assets)
      .set({
        ...fields,
        ...(note === undefined ? {} : { note: note || null }),
        ...(release === undefined
          ? {}
          : { releasedOn: release?.date ?? null, salePrice: release?.price ?? null }),
        updatedAt: new Date(),
      })
      .where(and(eq(assets.id, id), eq(assets.userId, userId)))

    const purchaseTouched =
      accountId !== undefined ||
      fields.purchasePrice !== undefined ||
      fields.purchaseDate !== undefined
    if (purchaseTouched) {
      const { accountId: wallet, purchasePrice, purchaseDate } = purchase
      await syncMove(
        tx,
        userId,
        id,
        'asset_buy',
        wallet && purchasePrice && purchaseDate
          ? { accountId: wallet, amount: purchasePrice, date: purchaseDate }
          : null,
      )
    }
    if (release !== undefined) {
      await syncMove(
        tx,
        userId,
        id,
        'asset_sell',
        release?.accountId && release.price
          ? { accountId: release.accountId, amount: release.price, date: release.date }
          : null,
      )
    }
  })

  return c.json(await findAsset(userId, id))
})

/** Deletes an asset with its purchase and sale moves; the wallets they touched follow. */
assetRoutes.delete('/:id', idParam, async (c) => {
  const userId = c.get('user').id
  const { id } = c.req.valid('param')

  const existing = await findAsset(userId, id)
  if (!existing) return apiError(c, 'not_found', 404)

  await db.transaction(async (tx) => {
    await tx
      .delete(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.assetId, id)))
    await tx.delete(assets).where(and(eq(assets.id, id), eq(assets.userId, userId)))
  })
  return c.body(null, 204)
})
