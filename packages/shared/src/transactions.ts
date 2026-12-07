import { z } from 'zod'
import { monthKeyPattern } from './dates'
import { MAX_AMOUNT } from './money'

export const TRANSACTION_TYPES = [
  'income',
  'expense',
  'transfer',
  'saving_deposit',
  'saving_withdrawal',
  'debt_borrow',
  'debt_lend',
  'debt_repay',
  'debt_collect',
  'adjustment_in',
  'adjustment_out',
  'asset_buy',
  'asset_sell',
] as const
export type TransactionType = (typeof TRANSACTION_TYPES)[number]

/** Money moved into ("isi") or out of ("culik") a savings goal. Neither income nor expense. */
export const SAVINGS_TYPES = ['saving_deposit', 'saving_withdrawal'] as const
export type SavingsType = (typeof SAVINGS_TYPES)[number]
export const isSavingsType = (type: TransactionType): type is SavingsType =>
  type === 'saving_deposit' || type === 'saving_withdrawal'

/**
 * Money moving because of a debt. Neither income nor expense:
 * - debt_borrow: borrowed money lands in a wallet (opens a "hutang")
 * - debt_lend: lent money leaves a wallet (opens a "piutang")
 * - debt_repay: paying a "hutang" back, money leaves a wallet
 * - debt_collect: a "piutang" is paid back to you, money lands in a wallet
 * Borrow/lend are created together with their debt (/api/debts); repay/collect are payments
 * recorded as transactions.
 */
export const DEBT_TYPES = ['debt_borrow', 'debt_lend', 'debt_repay', 'debt_collect'] as const
export type DebtType = (typeof DEBT_TYPES)[number]
export const isDebtType = (type: TransactionType): type is DebtType =>
  (DEBT_TYPES as readonly TransactionType[]).includes(type)
export const DEBT_PAYMENT_TYPES = ['debt_repay', 'debt_collect'] as const
export type DebtPaymentType = (typeof DEBT_PAYMENT_TYPES)[number]

/**
 * A balance correction ("Sesuaikan saldo" > "Koreksi saja"): the wallet's balance moves up
 * (adjustment_in) or down (adjustment_out) to match reality, without counting as income or
 * expense in any report.
 */
export const ADJUSTMENT_TYPES = ['adjustment_in', 'adjustment_out'] as const
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number]
export const isAdjustmentType = (type: TransactionType): type is AdjustmentType =>
  type === 'adjustment_in' || type === 'adjustment_out'

/**
 * Money turned into an asset (asset_buy, out of a wallet) or back into money (asset_sell, into a
 * wallet). Neither income nor expense: what you own stays the same, only its form changes. Both
 * are written together with their asset (/api/assets) and only change through it.
 */
export const ASSET_TYPES = ['asset_buy', 'asset_sell'] as const
export type AssetType = (typeof ASSET_TYPES)[number]
export const isAssetType = (type: TransactionType): type is AssetType =>
  type === 'asset_buy' || type === 'asset_sell'

/** Types that put money into the wallet in `accountId` (all others take money out of it). */
export const WALLET_INFLOW_TYPES = [
  'income',
  'saving_withdrawal',
  'debt_borrow',
  'debt_collect',
  'adjustment_in',
  'asset_sell',
] as const satisfies readonly TransactionType[]

const common = {
  amount: z.number().int().positive().max(MAX_AMOUNT),
  date: z.iso.date(),
  note: z.string().trim().max(200).nullish(),
}

/**
 * Income goes into `accountId`, expense comes out of it, transfer moves `accountId` ->
 * `toAccountId`. A savings deposit moves money from `accountId` into goal `goalId`; a
 * withdrawal moves it from the goal back into `accountId`. A debt payment pays a "hutang"
 * from `accountId` (debt_repay) or receives a "piutang" payment into it (debt_collect). A
 * balance correction moves `accountId` up (adjustment_in) or down (adjustment_out).
 */
export const transactionInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('income'), accountId: z.uuid(), categoryId: z.uuid(), ...common }),
  z.object({ type: z.literal('expense'), accountId: z.uuid(), categoryId: z.uuid(), ...common }),
  z
    .object({ type: z.literal('transfer'), accountId: z.uuid(), toAccountId: z.uuid(), ...common })
    .refine((t) => t.accountId !== t.toAccountId, {
      message: 'source and destination must differ',
      path: ['toAccountId'],
    }),
  z.object({ type: z.literal('saving_deposit'), accountId: z.uuid(), goalId: z.uuid(), ...common }),
  z.object({
    type: z.literal('saving_withdrawal'),
    accountId: z.uuid(),
    goalId: z.uuid(),
    ...common,
  }),
  z.object({ type: z.literal('debt_repay'), accountId: z.uuid(), debtId: z.uuid(), ...common }),
  z.object({ type: z.literal('debt_collect'), accountId: z.uuid(), debtId: z.uuid(), ...common }),
  z.object({ type: z.literal('adjustment_in'), accountId: z.uuid(), ...common }),
  z.object({ type: z.literal('adjustment_out'), accountId: z.uuid(), ...common }),
])
export type TransactionInput = z.infer<typeof transactionInputSchema>

/** Most results a search across all months returns (newest first). */
export const SEARCH_LIMIT = 100

/**
 * GET /api/transactions: one month (`month`), a search across all months (`q`, at most
 * SEARCH_LIMIT results), or the history of one savings goal (`goalId`) or debt (`debtId`).
 * The filters narrow any of them.
 */
export const transactionListQuerySchema = z
  .object({
    month: z.string().regex(monthKeyPattern).optional(),
    /** Matches the note, category, savings goal, debt person or asset, case-insensitive. */
    q: z.string().trim().min(1).max(100).optional(),
    type: z.enum(TRANSACTION_TYPES).optional(),
    categoryId: z.uuid().optional(),
    /** Matches either side of a transfer. */
    accountId: z.uuid().optional(),
    goalId: z.uuid().optional(),
    debtId: z.uuid().optional(),
  })
  .refine(
    (query) => query.month !== undefined || query.q !== undefined || query.goalId || query.debtId,
    { message: 'month, q, goalId or debtId is required' },
  )
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>

/**
 * DELETE /api/debts/:id and /api/savings/:id. Without withTransactions=true, a debt with
 * payments or a goal with isi/culik is refused (409); with it, those transactions are deleted
 * too and every wallet balance is recomputed. Opt-in, so a client that only promised "this one
 * record" in its confirmation can never remove more.
 */
export const cascadeDeleteQuerySchema = z.object({
  withTransactions: z.stringbool().optional(),
})

export type TransactionFilters = Pick<
  TransactionListQuery,
  'type' | 'categoryId' | 'accountId' | 'goalId' | 'debtId'
>

/** The same filter rules the API applies, for filtering an already loaded month. */
export function matchesFilters(
  t: Pick<Transaction, 'type' | 'categoryId' | 'accountId' | 'toAccountId' | 'goalId' | 'debtId'>,
  filters: TransactionFilters,
): boolean {
  if (filters.type && t.type !== filters.type) return false
  if (filters.categoryId && t.categoryId !== filters.categoryId) return false
  if (filters.goalId && t.goalId !== filters.goalId) return false
  if (filters.debtId && t.debtId !== filters.debtId) return false
  if (
    filters.accountId &&
    t.accountId !== filters.accountId &&
    t.toAccountId !== filters.accountId
  ) {
    return false
  }
  return true
}

export type Transaction = {
  id: string
  type: TransactionType
  amount: number
  accountId: string
  toAccountId: string | null
  categoryId: string | null
  /** Savings deposits and withdrawals only. */
  goalId: string | null
  /** Debt openings and payments only. */
  debtId: string | null
  /** Asset purchases and sales only. */
  assetId: string | null
  /** Local calendar date, "YYYY-MM-DD". */
  date: string
  note: string | null
  createdAt: string
}
