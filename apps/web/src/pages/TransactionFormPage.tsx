import {
  type Account,
  type AdjustmentType,
  type Category,
  formatRupiah,
  isAdjustmentType,
  isAssetType,
  isDebtType,
  isSavingsType,
  type Transaction,
  type TransactionInput,
} from '@finance/shared'
import { LoaderCircle, Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router'
import { AmountInput } from '../components/AmountInput'
import { CategoryBadge } from '../components/Badges'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { AccountPicker, DateField } from '../components/Pickers'
import { ListSkeleton, LoadError } from '../components/QueryState'
import { SegmentedControl } from '../components/SegmentedControl'
import { HeaderIconButton, SubPageHeader } from '../components/SubPageHeader'
import { dangerButtonClass, inputClass, labelClass, primaryButtonClass } from '../components/ui'
import { clearDraft, useDraftField } from '../lib/drafts'
import { errorMessage } from '../lib/errors'
import { formatDate, todayKey } from '../lib/format'
import { readLastAccount, rememberAccount } from '../lib/lastAccount'
import { useGoBack, useMounted } from '../lib/navigation'
import {
  deletedToast,
  undoCreate,
  useAccounts,
  useCategories,
  useDeleteTransaction,
  useSaveTransaction,
  useTransaction,
} from '../lib/queries'
import { toast, undoable } from '../lib/toast'
import { transactionTypes } from '../lib/visuals'

/** The kinds this form records. Savings deposits/withdrawals have their own screens. */
const FORM_TYPES = ['expense', 'income', 'transfer'] as const
type FormType = (typeof FORM_TYPES)[number]
/** Corrections from "Sesuaikan saldo" are made there, but edited here like any entry. */
type DraftType = FormType | AdjustmentType

/** Create (/transaksi/baru?type=expense) or edit (/transaksi/:id) a transaction. */
export function TransactionFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const transaction = useTransaction(id)
  const accounts = useAccounts()
  const categories = useCategories()

  const title = id ? 'Ubah transaksi' : 'Catat transaksi'
  const failed = [transaction, accounts, categories].find((q) => q.isError)

  if (failed) {
    return (
      <Screen title={title}>
        <LoadError error={failed.error} onRetry={() => failed.refetch()} />
      </Screen>
    )
  }
  if ((id && !transaction.data) || !accounts.data || !categories.data) {
    return (
      <Screen title={title}>
        <ListSkeleton rows={3} />
      </Screen>
    )
  }

  // Savings entries are managed on their goal's page.
  if (transaction.data && isSavingsType(transaction.data.type)) {
    return <Navigate to={`/tabungan/${transaction.data.goalId}`} replace />
  }
  // Debt openings and payments are managed on the debt's page.
  if (transaction.data && isDebtType(transaction.data.type)) {
    return <Navigate to={`/hutang/${transaction.data.debtId}`} replace />
  }
  // An asset's purchase and sale are managed on the asset's page.
  if (transaction.data && isAssetType(transaction.data.type)) {
    return <Navigate to={`/aset/${transaction.data.assetId}`} replace />
  }

  const requested = params.get('type') as FormType | null
  const type = requested && FORM_TYPES.includes(requested) ? requested : 'expense'

  return (
    <TransactionForm
      key={transaction.data?.id ?? 'new'}
      existing={transaction.data}
      initialType={type}
      accounts={accounts.data}
      categories={categories.data}
    />
  )
}

function Screen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col lg:max-w-xl">
      <SubPageHeader title={title} backTo="/transaksi" />
      {children}
    </div>
  )
}

type Draft = {
  type: DraftType
  amount: number
  accountId: string
  toAccountId: string
  categoryId: string
  date: string
  note: string
}

function initialDraft(
  existing: Transaction | undefined,
  type: FormType,
  accounts: Account[],
): Draft {
  if (existing) {
    return {
      type: existing.type as DraftType, // savings and debt entries never reach this form
      amount: existing.amount,
      accountId: existing.accountId,
      toAccountId: existing.toAccountId ?? '',
      categoryId: existing.categoryId ?? '',
      date: existing.date,
      note: existing.note ?? '',
    }
  }
  const active = accounts.filter((a) => !a.archived)
  const last = readLastAccount()
  const from = active.find((a) => a.id === last)?.id ?? active[0]?.id ?? ''
  const to = active.find((a) => a.id !== from)?.id ?? ''
  return {
    type,
    amount: 0,
    accountId: from,
    toAccountId: to,
    categoryId: '',
    date: todayKey(),
    note: '',
  }
}

// Expense first: it is what gets recorded most, and matches the quick-add sheet.
const typeOptions = (['expense', 'income', 'transfer'] as const).map((t) => ({
  value: t,
  label: transactionTypes[t].label,
}))
const adjustmentOptions = (['adjustment_in', 'adjustment_out'] as const).map((t) => ({
  value: t,
  label: transactionTypes[t].label,
}))

function TransactionForm({
  existing,
  initialType,
  accounts,
  categories,
}: {
  existing: Transaction | undefined
  initialType: FormType
  accounts: Account[]
  categories: Category[]
}) {
  const draftKey = `transaction:${useLocation().key}:${existing ? JSON.stringify(existing) : 'new'}`
  const [draft, setDraft] = useDraftField(draftKey, 'draft', () =>
    initialDraft(existing, initialType, accounts),
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))

  const save = useSaveTransaction()
  const mounted = useMounted()
  const remove = useDeleteTransaction()
  const goBack = useGoBack('/transaksi')

  // Archived wallets and categories stay visible only when this entry uses them, now or as
  // saved (so picking another one by mistake can be undone).
  const usable = (item: { id: string; archived: boolean }, ...ids: (string | null | undefined)[]) =>
    !item.archived || ids.includes(item.id)
  const accountChoices = accounts.filter((a) =>
    usable(a, draft.accountId, draft.toAccountId, existing?.accountId, existing?.toAccountId),
  )
  // The wallet list may still be loading or refreshing when the form opens: fall back to the
  // first suitable wallet instead of leaving a picker empty (and the save button disabled).
  const accountId = draft.accountId || accountChoices[0]?.id || ''
  const toAccountId = draft.toAccountId || accountChoices.find((a) => a.id !== accountId)?.id || ''
  const categoryChoices = categories.filter(
    (c) => c.type === draft.type && usable(c, draft.categoryId, existing?.categoryId),
  )

  const isTransfer = draft.type === 'transfer'
  const isAdjustment = isAdjustmentType(draft.type)
  const valid =
    draft.amount > 0 &&
    accountId !== '' &&
    (isTransfer
      ? toAccountId !== '' && toAccountId !== accountId
      : isAdjustment || categoryChoices.some((c) => c.id === draft.categoryId))

  function changeType(type: FormType) {
    const keepCategory = categories.some((c) => c.id === draft.categoryId && c.type === type)
    set({ type, categoryId: keepCategory ? draft.categoryId : '' })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid || save.isPending) return
    const common = { amount: draft.amount, date: draft.date, note: draft.note.trim() || null }
    const { type } = draft
    const input: TransactionInput =
      type === 'transfer'
        ? { type, ...common, accountId, toAccountId }
        : isAdjustmentType(type)
          ? { type, ...common, accountId }
          : { type, ...common, accountId, categoryId: draft.categoryId }
    // mutateAsync: if the user already left, still clear the draft and confirm the save.
    save.mutateAsync({ id: existing?.id, input }).then(
      (saved) => {
        rememberAccount(accountId)
        clearDraft(draftKey)
        if (existing) toast('Perubahan disimpan')
        else {
          undoable(
            `${transactionTypes[saved.type].label} ${formatRupiah(saved.amount)} dicatat`,
            () => undoCreate(saved.id),
          )
        }
        if (mounted.current) goBack()
      },
      () => {}, // shown through save.error
    )
  }

  if (accountChoices.length === 0) {
    return (
      <Screen title="Catat transaksi">
        <p className="mx-4 text-slate-600 dark:text-slate-300">
          Belum ada dompet aktif.{' '}
          <Link to="/pengaturan/dompet" className="font-medium text-emerald-600 underline">
            Tambahkan dompet
          </Link>{' '}
          dulu untuk mulai mencatat.
        </p>
      </Screen>
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col lg:max-w-xl">
      <SubPageHeader
        title={
          isAdjustment ? 'Ubah koreksi saldo' : existing ? 'Ubah transaksi' : 'Catat transaksi'
        }
        backTo="/transaksi"
        action={
          existing && (
            <HeaderIconButton label="Hapus transaksi" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-5" aria-hidden />
            </HeaderIconButton>
          )
        }
      />

      <form id="transaction-form" onSubmit={submit} className="flex-1 space-y-6 px-4 pb-6">
        {isAdjustmentType(draft.type) ? (
          <SegmentedControl
            label="Arah koreksi"
            value={draft.type}
            options={adjustmentOptions}
            onChange={(type) => set({ type })}
          />
        ) : (
          <SegmentedControl
            label="Jenis transaksi"
            value={draft.type}
            options={typeOptions}
            onChange={changeType}
          />
        )}

        <div>
          <label htmlFor="amount" className={labelClass}>
            Jumlah
          </label>
          <AmountInput
            id="amount"
            value={draft.amount}
            onChange={(amount) => set({ amount })}
            autoFocus={!existing}
            toneClass={transactionTypes[draft.type].amountClass}
          />
        </div>

        {isTransfer ? (
          <>
            <AccountPicker
              label="Dari dompet"
              accounts={accountChoices}
              value={accountId}
              onChange={(accountId) =>
                set({
                  accountId,
                  // Never leave both sides on the same wallet.
                  toAccountId:
                    accountId === toAccountId
                      ? (accountChoices.find((a) => a.id !== accountId)?.id ?? '')
                      : toAccountId,
                })
              }
            />
            <AccountPicker
              label="Ke dompet"
              accounts={accountChoices.filter((a) => a.id !== accountId)}
              value={toAccountId}
              onChange={(toAccountId) => set({ toAccountId })}
            />
            {accountChoices.length < 2 && (
              <p className="text-sm text-slate-500">
                Transfer butuh minimal dua dompet.{' '}
                <Link to="/pengaturan/dompet" className="font-medium text-emerald-600 underline">
                  Tambah dompet
                </Link>
              </p>
            )}
          </>
        ) : isAdjustment ? (
          <>
            <AccountPicker
              label="Dompet"
              accounts={accountChoices}
              value={accountId}
              onChange={(accountId) => set({ accountId })}
            />
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Koreksi dari Sesuaikan saldo: mengubah saldo dompet tanpa dihitung sebagai pemasukan
              atau pengeluaran di laporan.
            </p>
          </>
        ) : (
          <>
            <fieldset>
              <div className="mb-1.5 flex items-center justify-between">
                <legend className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Kategori
                </legend>
                <Link
                  to="/pengaturan/kategori"
                  className="text-sm font-medium text-emerald-600 dark:text-emerald-400"
                >
                  Atur
                </Link>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {categoryChoices.map((category) => {
                  const selected = category.id === draft.categoryId
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => set({ categoryId: category.id })}
                      className={`flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 transition ${
                        selected
                          ? 'bg-emerald-50 ring-2 ring-emerald-500 dark:bg-emerald-950'
                          : 'hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/50 dark:active:bg-slate-800'
                      }`}
                    >
                      <CategoryBadge icon={category.icon} color={category.color} />
                      <span className="line-clamp-2 text-center text-xs leading-tight">
                        {category.name}
                      </span>
                    </button>
                  )
                })}
              </div>
            </fieldset>
            <AccountPicker
              label="Dompet"
              accounts={accountChoices}
              value={accountId}
              onChange={(accountId) => set({ accountId })}
            />
          </>
        )}

        <DateField value={draft.date} onChange={(date) => set({ date })} />

        <div>
          <label htmlFor="note" className={labelClass}>
            Catatan
          </label>
          <input
            id="note"
            value={draft.note}
            onChange={(e) => set({ note: e.target.value })}
            maxLength={200}
            placeholder="Opsional, mis. nasi padang"
            autoComplete="off"
            enterKeyHint="done"
            className={inputClass}
          />
        </div>

        {save.error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            {errorMessage(save.error)}
          </p>
        )}

        {existing && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className={dangerButtonClass}
          >
            <Trash2 className="size-4" aria-hidden />
            Hapus transaksi ini
          </button>
        )}
      </form>

      {/* Sticky, not fixed: it moves with the page when the page slides in. */}
      <div className="scroll-edge-bottom sticky bottom-0 z-10 mt-auto px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        <button
          type="submit"
          form="transaction-form"
          disabled={!valid || save.isPending}
          className={primaryButtonClass}
        >
          {save.isPending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Simpan
        </button>
      </div>

      {existing && (
        <ConfirmSheet
          open={confirmDelete}
          title="Hapus transaksi?"
          message={deleteMessage(existing, accounts, categories)}
          confirmLabel="Hapus"
          pending={remove.isPending}
          error={remove.error ? errorMessage(remove.error) : null}
          onConfirm={() =>
            remove.mutate(existing.id, {
              onSuccess: () => {
                clearDraft(draftKey)
                deletedToast('Transaksi dihapus', existing)
                goBack()
              },
            })
          }
          onClose={() => {
            setConfirmDelete(false)
            remove.reset()
          }}
        />
      )}
    </div>
  )
}

/** "Pengeluaran Rp 38.000 · Makan & Minum · 15 Nov 2026 akan dihapus permanen. Saldo Tunai …" */
function deleteMessage(t: Transaction, accounts: Account[], categories: Category[]) {
  const wallet = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? 'dompet terhapus'
  const amount = formatRupiah(t.amount)
  const what =
    t.type === 'transfer'
      ? `Transfer ${amount} dari ${wallet(t.accountId)} ke ${wallet(t.toAccountId)}`
      : isAdjustmentType(t.type)
        ? `Koreksi saldo ${transactionTypes[t.type].sign}${amount}`
        : `${t.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} ${amount} · ${
            categories.find((c) => c.id === t.categoryId)?.name ?? 'Tanpa kategori'
          }`
  // Removing money that came in lowers the balance again, and the other way round.
  const cameIn = t.type === 'income' || t.type === 'adjustment_in'
  const effect =
    t.type === 'transfer'
      ? `Uangnya kembali ke ${wallet(t.accountId)}.`
      : `Saldo ${wallet(t.accountId)} ${cameIn ? 'berkurang' : 'bertambah'} ${amount}.`
  return `${what} · ${formatDate(t.date)} akan dihapus permanen. ${effect}`
}
