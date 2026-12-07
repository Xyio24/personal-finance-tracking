import { type Account, type AdjustmentMode, balanceAdjustment, formatRupiah } from '@finance/shared'
import { LoaderCircle } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { errorMessage } from '../lib/errors'
import { formatSignedRupiah, todayKey } from '../lib/format'
import { useMounted } from '../lib/navigation'
import { undoCreate, useAdjustBalance } from '../lib/queries'
import { undoable } from '../lib/toast'
import { AmountInput } from './AmountInput'
import { DateField } from './Pickers'
import { SegmentedControl } from './SegmentedControl'
import { Sheet, SheetFooter } from './Sheet'
import { inputClass, labelClass, primaryButtonClass } from './ui'

const modeOptions = [
  { value: 'unrecorded', label: 'Lupa dicatat' },
  { value: 'correction', label: 'Koreksi saja' },
] as const

const hintClass = 'mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400'

/**
 * "Sesuaikan saldo": type what the wallet really holds and the app records the difference, as
 * forgotten income/expense ("Tak tercatat", counted in reports) or as a plain correction.
 */
export function AdjustBalanceSheet({
  account,
  open,
  onClose,
  onDone,
}: {
  account: Account | null
  open: boolean
  onClose: () => void
  /** After saving; defaults to closing the sheet. */
  onDone?: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Sesuaikan saldo">
      {account && <AdjustBalanceForm account={account} onDone={onDone ?? onClose} />}
    </Sheet>
  )
}

function AdjustBalanceForm({ account, onDone }: { account: Account; onDone: () => void }) {
  // null until something is typed: an empty field is not a claim that the wallet is empty.
  const [real, setReal] = useState<number | null>(null)
  const [mode, setMode] = useState<AdjustmentMode>('unrecorded')
  const [date, setDate] = useState(todayKey)
  const [note, setNote] = useState('')
  const adjust = useAdjustBalance()
  const mounted = useMounted()

  const move = real === null ? null : balanceAdjustment(account.balance, real, mode)
  const difference = real === null ? null : real - account.balance

  function submit(event: FormEvent) {
    event.preventDefault()
    if (real === null || !move || adjust.isPending) return
    // mutateAsync: the sheet may be closed while saving; the undo must still be offered.
    adjust
      .mutateAsync({
        accountId: account.id,
        balance: real,
        mode,
        date,
        note: note.trim() || null,
      })
      .then(
        (saved) => {
          undoable(`Saldo ${account.name} jadi ${formatRupiah(real)}`, () => undoCreate(saved.id))
          if (mounted.current) onDone()
        },
        () => {}, // shown through adjust.error
      )
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-900/[0.04] px-4 py-3 text-sm dark:bg-white/[0.06]">
        <span className="text-slate-500 dark:text-slate-400">Saldo di aplikasi</span>
        <span
          className={`font-semibold tabular-nums ${account.balance < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}
        >
          {formatRupiah(account.balance)}
        </span>
      </div>

      <div>
        <label htmlFor="adjust-balance" className={labelClass}>
          Saldo sebenarnya di {account.name}
        </label>
        <AmountInput id="adjust-balance" value={real ?? 0} onChange={setReal} autoFocus />
        {difference === null ? (
          <p className={hintClass}>Lihat saldo di aplikasi bank, e-wallet, atau hitung uangnya.</p>
        ) : difference === 0 ? (
          <p className={hintClass}>Sudah sama, tidak ada yang perlu disesuaikan.</p>
        ) : (
          <p
            className={`mt-1.5 text-sm font-semibold tabular-nums ${difference < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}
          >
            Selisih {formatSignedRupiah(difference)}
          </p>
        )}
      </div>

      <fieldset className="min-w-0">
        <legend className={labelClass}>Selisihnya karena</legend>
        <SegmentedControl
          label="Jenis penyesuaian"
          value={mode}
          options={modeOptions}
          onChange={setMode}
        />
        <p className={hintClass}>
          {mode === 'unrecorded'
            ? `Ada uang ${difference !== null && difference > 0 ? 'masuk' : 'keluar'} yang lupa dicatat. Selisihnya jadi ${difference !== null && difference > 0 ? 'pemasukan' : 'pengeluaran'} “Tak tercatat” dan ikut dihitung di laporan.`
            : 'Angkanya saja yang keliru, mis. salah ketik atau saldo awal yang salah. Saldo dibetulkan tanpa masuk laporan.'}
        </p>
      </fieldset>

      <DateField value={date} onChange={setDate} />

      <div>
        <label htmlFor="adjust-note" className={labelClass}>
          Catatan
        </label>
        <input
          id="adjust-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          placeholder="Opsional, mis. parkir dan jajan kecil"
          autoComplete="off"
          enterKeyHint="done"
          className={inputClass}
        />
      </div>

      <SheetFooter error={adjust.error ? errorMessage(adjust.error) : null}>
        <button type="submit" disabled={!move || adjust.isPending} className={primaryButtonClass}>
          {adjust.isPending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Sesuaikan saldo
        </button>
      </SheetFooter>
    </form>
  )
}
