import { z } from 'zod'
import { MAX_AMOUNT } from './money'
import type { TransactionType } from './transactions'

export const ACCOUNT_TYPES = ['cash', 'bank', 'ewallet', 'other'] as const
export const accountTypeSchema = z.enum(ACCOUNT_TYPES)
export type AccountType = z.infer<typeof accountTypeSchema>

const accountFields = {
  name: z.string().trim().min(1).max(50),
  type: accountTypeSchema,
  /** Balance when tracking started. Can be negative (e.g. a credit card). */
  initialBalance: z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT),
}

export const accountInputSchema = z.object(accountFields)
export type AccountInput = z.infer<typeof accountInputSchema>

export const accountUpdateSchema = z
  .object(accountFields)
  .partial()
  .extend({ archived: z.boolean().optional() })
export type AccountUpdate = z.infer<typeof accountUpdateSchema>

export type Account = {
  id: string
  name: string
  type: AccountType
  initialBalance: number
  /** Initial balance plus every transaction touching this account. Never stored. */
  balance: number
  archived: boolean
  createdAt: string
}

/**
 * How "Sesuaikan saldo" records the gap between the app's balance and the real one:
 * - unrecorded ("Lupa dicatat"): money really came or went without being written down. It
 *   becomes income or expense in the "Tak tercatat" category and counts in reports.
 * - correction ("Koreksi saja"): the number was simply wrong (a typo, a wrong starting
 *   balance). It becomes adjustment_in / adjustment_out, which reports ignore.
 */
export const ADJUSTMENT_MODES = ['unrecorded', 'correction'] as const
export type AdjustmentMode = (typeof ADJUSTMENT_MODES)[number]

/** POST /api/accounts/:id/adjustments: the wallet really holds `balance` now. */
export const balanceAdjustmentSchema = z.object({
  balance: z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT),
  mode: z.enum(ADJUSTMENT_MODES),
  /** When the unrecorded money moved; the transaction is dated on it. */
  date: z.iso.date(),
  note: z.string().trim().max(200).nullish(),
})
export type BalanceAdjustment = z.infer<typeof balanceAdjustmentSchema>

/**
 * The transaction that takes a wallet from `current` to `real`, or null when they already
 * match. The amount may exceed MAX_AMOUNT (from -1 triliun to +1 triliun); callers refuse that.
 */
export function balanceAdjustment(
  current: number,
  real: number,
  mode: AdjustmentMode,
): {
  type: Extract<TransactionType, 'income' | 'expense' | 'adjustment_in' | 'adjustment_out'>
  amount: number
} | null {
  const difference = real - current
  if (difference === 0) return null
  const up = difference > 0
  if (mode === 'unrecorded')
    return { type: up ? 'income' : 'expense', amount: Math.abs(difference) }
  return { type: up ? 'adjustment_in' : 'adjustment_out', amount: Math.abs(difference) }
}
