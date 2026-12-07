import { z } from 'zod'
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  type CategoryColor,
  type CategoryIcon,
} from './categories'
import { MAX_AMOUNT } from './money'

/**
 * Assets ("aset"): things you own that are worth money, such as a phone, a laptop or a motorbike.
 * What one is worth now (`value`) counts in net worth until it is sold or let go. Buying and
 * selling can each move money in a wallet, or not (already owned, a gift, a sale paid in cash
 * that was never recorded).
 */

/** Icons offered for an asset. Any category icon is accepted. */
export const ASSET_ICONS = [
  'smartphone',
  'laptop',
  'tablet',
  'headphones',
  'watch',
  'camera',
  'monitor',
  'tv',
  'gamepad',
  'speaker',
  'keyboard',
  'printer',
  'bike',
  'motorbike',
  'car',
  'sofa',
  'gem',
  'package',
] as const satisfies readonly CategoryIcon[]

const price = z.number().int().positive().max(MAX_AMOUNT)

const assetFields = {
  name: z.string().trim().min(1).max(40),
  icon: z.enum(CATEGORY_ICONS),
  color: z.enum(CATEGORY_COLORS),
  /** What it would sell for now: an estimate, updated now and then. */
  value: z.number().int().min(0).max(MAX_AMOUNT),
  purchasePrice: price.nullable(),
  purchaseDate: z.iso.date().nullable(),
  note: z.string().trim().max(200).nullish(),
  /**
   * Wallet the purchase was paid from: the price leaves it on the purchase date. null when the
   * purchase moved no recorded money (owned before tracking started, a gift).
   */
  accountId: z.uuid().nullable(),
}

/** A purchase paid from a wallet needs its price and date. */
export const isPurchaseComplete = (asset: {
  accountId: string | null
  purchasePrice: number | null
  purchaseDate: string | null
}) => asset.accountId === null || (asset.purchasePrice !== null && asset.purchaseDate !== null)

const purchaseIssue = {
  message: 'a purchase paid from a wallet needs its price and date',
  path: ['accountId'],
}

/** POST /api/assets */
export const assetInputSchema = z.object(assetFields).refine(isPurchaseComplete, purchaseIssue)
export type AssetInput = z.infer<typeof assetInputSchema>

/** Sold, given away, lost or broken: from then on it no longer counts in net worth. */
export const assetReleaseSchema = z
  .object({
    date: z.iso.date(),
    /** What it sold for; null when nothing came back (given away, lost, broken). */
    price: price.nullable(),
    /** Wallet the money went into; null when it went nowhere recorded. Needs a price. */
    accountId: z.uuid().nullable(),
  })
  .refine((release) => release.accountId === null || release.price !== null, {
    message: 'money can only go into a wallet with a price',
    path: ['accountId'],
  })
export type AssetRelease = z.infer<typeof assetReleaseSchema>

/**
 * PATCH /api/assets/:id. Every field can be corrected; the purchase and sale moves follow. The
 * server checks isPurchaseComplete on the result. `release: null` undoes a sale.
 */
export const assetUpdateSchema = z
  .object(assetFields)
  .partial()
  .extend({ release: assetReleaseSchema.nullable().optional() })
export type AssetUpdate = z.infer<typeof assetUpdateSchema>

export type Asset = {
  id: string
  name: string
  icon: CategoryIcon
  color: CategoryColor
  value: number
  purchasePrice: number | null
  purchaseDate: string | null
  note: string | null
  /** Wallet the purchase was paid from, if it was. */
  accountId: string | null
  /** Set once sold or let go. */
  release: AssetRelease | null
  createdAt: string
}

/** What the assets still owned are worth together. */
export function ownedAssetsValue(assets: readonly Pick<Asset, 'value' | 'release'>[]): number {
  return assets.reduce((sum, asset) => (asset.release ? sum : sum + asset.value), 0)
}

/**
 * Worth now (or sold for) compared with what it cost: negative when it lost value. null without
 * a purchase price, or when it was let go without a price.
 */
export function assetChange(
  asset: Pick<Asset, 'value' | 'purchasePrice' | 'release'>,
): { amount: number; ratio: number } | null {
  if (asset.purchasePrice === null) return null
  const worth = asset.release ? asset.release.price : asset.value
  if (worth === null) return null
  const amount = worth - asset.purchasePrice
  return { amount, ratio: amount / asset.purchasePrice }
}
