import { type Account, type Asset, formatRupiah } from '@finance/shared'
import { LoaderCircle } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { errorMessage } from '../lib/errors'
import { formatDate, formatSignedRupiah, todayKey } from '../lib/format'
import { rememberAccount } from '../lib/lastAccount'
import { useMounted } from '../lib/navigation'
import { patchAsset, useUpdateAsset } from '../lib/queries'
import { undoable } from '../lib/toast'
import { AmountInput } from './AmountInput'
import { AccountPicker, DateField } from './Pickers'
import { SegmentedControl } from './SegmentedControl'
import { SheetFooter } from './Sheet'
import { labelClass, primaryButtonClass } from './ui'

const hintClass = 'mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400'

type ReleaseKind = 'sold' | 'gone'

const kindOptions = [
  { value: 'sold', label: 'Dijual' },
  { value: 'gone', label: 'Dilepas' },
] as const

/**
 * Sold, or let go without money (given away, lost, broken): from then on the asset no longer
 * counts in net worth. A sale can bring money into a wallet. Also corrects a recorded sale.
 */
export function AssetReleaseForm({
  asset,
  accounts,
  onDone,
}: {
  asset: Asset
  accounts: Account[]
  onDone: () => void
}) {
  const previous = asset.release
  const saleWallet = previous ? previous.accountId : asset.accountId
  // An archived wallet stays selectable for the sale that already went into it.
  const choices = accounts.filter((a) => !a.archived || a.id === previous?.accountId)
  const [kind, setKind] = useState<ReleaseKind>(
    previous && previous.price === null ? 'gone' : 'sold',
  )
  const [price, setPrice] = useState(previous?.price ?? asset.value)
  // A sale usually lands where the purchase was paid from; without one, the user picks.
  const [accountId, setAccountId] = useState(
    choices.some((a) => a.id === saleWallet) ? (saleWallet ?? '') : '',
  )
  const [date, setDate] = useState(previous?.date ?? todayKey())
  const update = useUpdateAsset()
  const mounted = useMounted()

  const sold = kind === 'sold'
  const beforePurchase = asset.purchaseDate !== null && date < asset.purchaseDate
  const valid = (!sold || price > 0) && !beforePurchase
  const walletName = choices.find((a) => a.id === accountId)?.name

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid || update.isPending) return
    const release = {
      date,
      price: sold ? price : null,
      accountId: sold && accountId ? accountId : null,
    }
    // mutateAsync: the sheet may be closed while saving; the undo must still be offered.
    update.mutateAsync({ id: asset.id, release }).then(
      () => {
        if (release.accountId) rememberAccount(release.accountId)
        const message = previous
          ? `Penjualan "${asset.name}" diperbarui`
          : sold
            ? `"${asset.name}" terjual ${formatRupiah(price)}`
            : `"${asset.name}" dilepas`
        undoable(message, () => patchAsset(asset.id, { release: previous }))
        if (mounted.current) onDone()
      },
      () => {}, // shown through update.error
    )
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <SegmentedControl label="Jenis" value={kind} options={kindOptions} onChange={setKind} />
        <p className={hintClass}>
          {sold
            ? 'Barangnya dijual dan ada uang yang diterima.'
            : 'Diberikan ke orang lain, hilang, atau rusak: tidak ada uang yang diterima.'}{' '}
          Setelah ini nilainya tidak lagi dihitung di kekayaan bersih.
        </p>
      </div>

      {sold && (
        <>
          <div>
            <label htmlFor="asset-sale-price" className={labelClass}>
              Harga jual
            </label>
            <AmountInput id="asset-sale-price" value={price} onChange={setPrice} />
            {asset.purchasePrice !== null && price > 0 && (
              <p className={hintClass}>
                {formatSignedRupiah(price - asset.purchasePrice)} dari harga beli{' '}
                {formatRupiah(asset.purchasePrice)}
              </p>
            )}
          </div>

          <div>
            <AccountPicker
              label="Uangnya masuk ke"
              accounts={choices}
              value={accountId}
              onChange={setAccountId}
              noneLabel="Tidak ke dompet"
            />
            <p className={hintClass}>
              {accountId
                ? `Harga jual masuk ke ${walletName ?? 'dompet ini'}. Tidak dihitung sebagai pemasukan di laporan: barangnya cuma berubah jadi uang.`
                : 'Tidak ada uang yang dicatat masuk, mis. uangnya langsung dipakai.'}
            </p>
          </div>
        </>
      )}

      <div>
        <DateField value={date} onChange={setDate} />
        {beforePurchase && asset.purchaseDate && (
          <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
            Tidak boleh sebelum tanggal beli ({formatDate(asset.purchaseDate)}).
          </p>
        )}
      </div>

      <SheetFooter error={update.error ? errorMessage(update.error) : null}>
        <button type="submit" disabled={!valid || update.isPending} className={primaryButtonClass}>
          {update.isPending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {previous ? 'Simpan' : sold ? 'Catat terjual' : 'Catat dilepas'}
        </button>
      </SheetFooter>
    </form>
  )
}

/** "Perbarui nilai": what the asset would sell for now. */
export function AssetValueForm({ asset, onDone }: { asset: Asset; onDone: () => void }) {
  const [value, setValue] = useState(asset.value)
  const update = useUpdateAsset()
  const mounted = useMounted()
  const changed = value !== asset.value

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!changed || update.isPending) return
    update.mutateAsync({ id: asset.id, value }).then(
      () => {
        undoable(`Nilai "${asset.name}" jadi ${formatRupiah(value)}`, () =>
          patchAsset(asset.id, { value: asset.value }),
        )
        if (mounted.current) onDone()
      },
      () => {}, // shown through update.error
    )
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-900/[0.04] px-4 py-3 text-sm dark:bg-white/[0.06]">
        <span className="text-slate-500 dark:text-slate-400">Nilai sebelumnya</span>
        <span className="font-semibold tabular-nums">{formatRupiah(asset.value)}</span>
      </div>

      <div>
        <label htmlFor="asset-new-value" className={labelClass}>
          Nilai sekarang
        </label>
        <AmountInput id="asset-new-value" value={value} onChange={setValue} autoFocus />
        <p className={hintClass}>
          Cek harga bekas barang yang sama di marketplace. Perubahan nilai tidak masuk laporan
          pemasukan/pengeluaran, hanya kekayaan bersih.
        </p>
      </div>

      <SheetFooter error={update.error ? errorMessage(update.error) : null}>
        <button
          type="submit"
          disabled={!changed || update.isPending}
          className={primaryButtonClass}
        >
          {update.isPending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Simpan nilai
        </button>
      </SheetFooter>
    </form>
  )
}
