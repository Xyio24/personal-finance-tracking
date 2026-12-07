import {
  type Account,
  type Asset,
  type Category,
  type Debt,
  formatRupiah,
  isAdjustmentType,
  isAssetType,
  isDebtType,
  type SavingsGoal,
  type Transaction,
} from '@finance/shared'
import { useMemo } from 'react'
import { Link } from 'react-router'
import { transactionTypes } from '../lib/visuals'
import { AdjustmentBadge, CategoryBadge, TransferBadge } from './Badges'
import { PersonAvatar } from './DebtVisuals'

export type Lookups = {
  accounts: Map<string, Account>
  categories: Map<string, Category>
  goals: Map<string, SavingsGoal>
  debts: Map<string, Debt>
  assets: Map<string, Asset>
}

/** Id -> item maps so rows can show names without extra requests. */
export function useLookups(
  accounts: Account[] | undefined,
  categories: Category[] | undefined,
  goals?: SavingsGoal[] | undefined,
  debts?: Debt[] | undefined,
  assets?: Asset[] | undefined,
) {
  return useMemo<Lookups>(
    () => ({
      accounts: new Map((accounts ?? []).map((a) => [a.id, a])),
      categories: new Map((categories ?? []).map((c) => [c.id, c])),
      goals: new Map((goals ?? []).map((g) => [g.id, g])),
      debts: new Map((debts ?? []).map((d) => [d.id, d])),
      assets: new Map((assets ?? []).map((a) => [a.id, a])),
    }),
    [accounts, categories, goals, debts, assets],
  )
}

/** "+Rp 1.500.000" / "−Rp 38.000" / "Rp 200.000" (transfer, savings). */
export function signedAmount(transaction: Pick<Transaction, 'type' | 'amount'>) {
  return `${transactionTypes[transaction.type].sign}${formatRupiah(transaction.amount)}`
}

export function TransactionRow({
  transaction: t,
  lookups,
}: {
  transaction: Transaction
  lookups: Lookups
}) {
  const account = lookups.accounts.get(t.accountId)?.name ?? 'Dompet terhapus'
  const withNote = (text: string) => (t.note ? `${t.note} · ${text}` : text)

  let badge: React.ReactNode
  let title: string
  let detail: string
  // Savings, debt and asset moves are managed on their own pages; the rest opens the edit form.
  let href = `/transaksi/${t.id}`

  if (t.type === 'transfer') {
    const target = lookups.accounts.get(t.toAccountId ?? '')?.name ?? 'Dompet terhapus'
    badge = <TransferBadge />
    title = t.note || 'Transfer'
    detail = `${account} → ${target}`
  } else if (t.type === 'saving_deposit' || t.type === 'saving_withdrawal') {
    const goal = lookups.goals.get(t.goalId ?? '')
    const name = goal?.name ?? 'tabungan'
    badge = <CategoryBadge icon={goal?.icon ?? 'piggy-bank'} color={goal?.color ?? 'emerald'} />
    title = t.type === 'saving_deposit' ? `Isi ${name}` : `Culik ${name} 🥷`
    detail = withNote(t.type === 'saving_deposit' ? `dari ${account}` : `ke ${account}`)
    href = `/tabungan/${t.goalId}`
  } else if (isDebtType(t.type)) {
    const person = lookups.debts.get(t.debtId ?? '')?.person
    const payable = t.type === 'debt_borrow' || t.type === 'debt_repay'
    const into = t.type === 'debt_borrow' || t.type === 'debt_collect'
    const label = transactionTypes[t.type].label
    badge = (
      <PersonAvatar
        debt={{ direction: payable ? 'payable' : 'receivable', person: person ?? '?' }}
      />
    )
    title = person ? `${label} ${into ? 'dari' : 'ke'} ${person}` : label
    detail = withNote(into ? `ke ${account}` : `dari ${account}`)
    href = `/hutang/${t.debtId}`
  } else if (isAssetType(t.type)) {
    const asset = lookups.assets.get(t.assetId ?? '')
    const name = asset?.name ?? 'aset'
    const bought = t.type === 'asset_buy'
    badge = <CategoryBadge icon={asset?.icon ?? 'package'} color={asset?.color ?? 'slate'} />
    title = bought ? `Beli ${name}` : `Jual ${name}`
    detail = withNote(bought ? `dari ${account}` : `ke ${account}`)
    href = `/aset/${t.assetId}`
  } else if (isAdjustmentType(t.type)) {
    badge = <AdjustmentBadge />
    title = 'Koreksi saldo'
    detail = withNote(account)
  } else {
    const category = lookups.categories.get(t.categoryId ?? '')
    badge = (
      <CategoryBadge
        icon={category?.icon ?? 'circle-ellipsis'}
        color={category?.color ?? 'slate'}
      />
    )
    title = category?.name ?? 'Tanpa kategori'
    detail = withNote(account)
  }

  return (
    <Link
      to={href}
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/50 dark:active:bg-slate-800"
    >
      {badge}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{detail}</span>
      </span>
      <span
        className={`shrink-0 text-sm font-semibold tabular-nums ${transactionTypes[t.type].amountClass}`}
      >
        {signedAmount(t)}
      </span>
    </Link>
  )
}
