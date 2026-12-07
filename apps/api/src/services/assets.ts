import type { Asset } from '@finance/shared'
import { asc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { assets, transactions } from '../db/schema'
import { toAsset } from '../lib/dto'

/** The wallet of an asset's purchase (asset_buy) or sale (asset_sell) move, if money moved. */
const walletOf = (type: 'asset_buy' | 'asset_sell') =>
  sql<
    string | null
  >`(array_agg(${transactions.accountId}) filter (where ${transactions.type} = ${type}))[1]`

/** Every asset of a user, oldest first. */
export async function listAssets(userId: string): Promise<Asset[]> {
  const rows = await db
    .select({ asset: assets, bought: walletOf('asset_buy'), sold: walletOf('asset_sell') })
    .from(assets)
    .leftJoin(transactions, eq(transactions.assetId, assets.id))
    .where(eq(assets.userId, userId))
    .groupBy(assets.id)
    .orderBy(asc(assets.createdAt), asc(assets.id))
  return rows.map(({ asset, bought, sold }) => toAsset(asset, bought, sold))
}

export async function findAsset(userId: string, id: string) {
  return (await listAssets(userId)).find((asset) => asset.id === id)
}
