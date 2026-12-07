import {
  type Account,
  ASSET_ICONS,
  type Asset,
  type CategoryColor,
  type CategoryIcon,
  formatRupiah,
} from '@finance/shared'
import { LoaderCircle, Trash2, X } from 'lucide-react'
import type { FormEvent } from 'react'
import { clearDraft, useDraftField } from '../lib/drafts'
import { errorMessage } from '../lib/errors'
import { formatDate, todayKey } from '../lib/format'
import { rememberAccount } from '../lib/lastAccount'
import { useMounted } from '../lib/navigation'
import { useCreateAsset, useUpdateAsset } from '../lib/queries'
import { AmountInput } from './AmountInput'
import { CategoryBadge } from './Badges'
import { AccountPicker, ColorPicker, IconPicker } from './Pickers'
import { SheetFooter } from './Sheet'
import { dangerButtonClass, inputClass, labelClass, primaryButtonClass } from './ui'

const amountBox = 'rounded-xl border border-slate-200 px-4 dark:border-slate-700'
const hintClass = 'mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400'

/**
 * Add an asset or correct one. The purchase can be paid from a wallet (the price leaves it on
 * the purchase date) or not (owned before tracking started, a gift). Selling is a separate sheet.
 */
export function AssetForm({
  asset,
  accounts,
  onDone,
  onDelete,
}: {
  asset: Asset | null
  accounts: Account[]
  onDone: (saved: Asset) => void
  /** Editing only: shows a delete button; the page asks for confirmation. */
  onDelete?: () => void
}) {
  // An archived wallet stays selectable for the asset that already uses it.
  const choices = accounts.filter((a) => !a.archived || a.id === asset?.accountId)
  // Typed values survive the sheet closing by accident; saving clears them.
  const draftKey = asset ? null : 'asset:new'
  const [name, setName] = useDraftField(draftKey, 'name', () => asset?.name ?? '')
  const [icon, setIcon] = useDraftField<CategoryIcon>(
    draftKey,
    'icon',
    () => asset?.icon ?? 'smartphone',
  )
  const [color, setColor] = useDraftField<CategoryColor>(
    draftKey,
    'color',
    () => asset?.color ?? 'sky',
  )
  const [price, setPrice] = useDraftField(draftKey, 'price', () => asset?.purchasePrice ?? 0)
  const [date, setDate] = useDraftField(draftKey, 'date', () => asset?.purchaseDate ?? '')
  // Starts out without a wallet: most things are owned long before they are recorded here.
  const [accountId, setAccountId] = useDraftField(
    draftKey,
    'accountId',
    () => asset?.accountId ?? '',
  )
  // A new asset is worth what it cost until said otherwise (null: follow the price).
  const [ownValue, setOwnValue] = useDraftField<number | null>(
    draftKey,
    'value',
    () => asset?.value ?? null,
  )
  const [note, setNote] = useDraftField(draftKey, 'note', () => asset?.note ?? '')

  const create = useCreateAsset()
  const update = useUpdateAsset()
  const mounted = useMounted()
  const saving = create.isPending || update.isPending
  const saveError = create.error ?? update.error

  const value = ownValue ?? price
  const walletName = choices.find((a) => a.id === accountId)?.name
  const missingPrice = accountId !== '' && price <= 0
  const valid = name.trim().length > 0 && !missingPrice && (accountId === '' || date !== '')

  function pickWallet(id: string) {
    setAccountId(id)
    // Money leaves a wallet on a day: default to today rather than block the save.
    if (id && !date) setDate(todayKey())
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid || saving) return
    const fields = {
      name: name.trim(),
      icon,
      color,
      value,
      purchasePrice: price || null,
      purchaseDate: date || null,
      note: note.trim() || null,
      accountId: accountId || null,
    }
    // mutateAsync: the sheet may be closed while saving; the draft must still be cleared.
    const request = asset
      ? update.mutateAsync({ id: asset.id, ...fields })
      : create.mutateAsync(fields)
    request.then(
      (result: Asset) => {
        if (accountId) rememberAccount(accountId)
        clearDraft(draftKey)
        if (mounted.current) onDone(result)
      },
      () => {}, // shown through the form's error
    )
  }

  const walletNotice =
    asset && purchaseChange(asset, { price, date, accountId: accountId || null }, accounts)

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex items-center gap-3">
        <CategoryBadge icon={icon} color={color} size="lg" />
        <div className="min-w-0 flex-1">
          <label htmlFor="asset-name" className={labelClass}>
            Nama barang
          </label>
          <input
            id="asset-name"
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="mis. iPhone 13, Laptop kerja"
            autoComplete="off"
          />
        </div>
      </div>

      <div>
        <label htmlFor="asset-price" className={labelClass}>
          Harga beli {!accountId && <span className="font-normal text-slate-400">(opsional)</span>}
        </label>
        <div className={amountBox}>
          <AmountInput id="asset-price" size="md" value={price} onChange={setPrice} />
        </div>
        {missingPrice && (
          <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
            Isi harganya, karena uangnya keluar dari {walletName ?? 'dompet'}.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="asset-date" className={labelClass}>
          Tanggal beli{' '}
          {!accountId && <span className="font-normal text-slate-400">(opsional)</span>}
        </label>
        <div className="flex gap-2">
          <input
            id="asset-date"
            type="date"
            value={date}
            max={todayKey()}
            onChange={(e) => setDate(e.target.value)}
            className={`${inputClass} min-w-0 flex-1`}
          />
          {date && !accountId && (
            <button
              type="button"
              onClick={() => setDate('')}
              aria-label="Hapus tanggal beli"
              className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-slate-900/5 text-slate-500 active:bg-slate-900/10 dark:bg-white/5"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div>
        <AccountPicker
          label="Dibayar dari"
          accounts={choices}
          value={accountId}
          onChange={pickWallet}
          noneLabel="Tidak dari dompet"
        />
        <p className={hintClass}>
          {accountId
            ? `Harga beli keluar dari ${walletName ?? 'dompet ini'}${date ? ` pada ${formatDate(date)}` : ''}. Tidak dihitung sebagai pengeluaran di laporan: uangnya cuma berubah jadi barang.`
            : 'Tidak ada uang yang berpindah, mis. barang yang sudah dimiliki sebelum mulai mencatat, atau hadiah.'}
        </p>
      </div>

      <div>
        <label htmlFor="asset-value" className={labelClass}>
          Nilai sekarang
        </label>
        <div className={amountBox}>
          <AmountInput id="asset-value" size="md" value={value} onChange={setOwnValue} />
        </div>
        <p className={hintClass}>
          Perkiraan harga kalau dijual sekarang, mis. dari harga bekas di marketplace. Ikut dihitung
          di kekayaan bersih.
          {asset === null && ownValue === null && price > 0 && ' Awalnya sama dengan harga beli.'}
        </p>
      </div>

      <IconPicker value={icon} color={color} onChange={setIcon} icons={ASSET_ICONS} />
      <ColorPicker value={color} onChange={setColor} />

      <div>
        <label htmlFor="asset-note" className={labelClass}>
          Catatan
        </label>
        <input
          id="asset-note"
          className={inputClass}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          placeholder="Opsional, mis. garansi sampai Mei"
          autoComplete="off"
          enterKeyHint="done"
        />
      </div>

      {asset && onDelete && (
        <button type="button" onClick={onDelete} className={dangerButtonClass}>
          <Trash2 className="size-4" aria-hidden />
          Hapus aset ini
        </button>
      )}

      <SheetFooter notice={walletNotice} error={saveError ? errorMessage(saveError) : null}>
        <button type="submit" disabled={!valid || saving} className={primaryButtonClass}>
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Simpan
        </button>
      </SheetFooter>
    </form>
  )
}

/**
 * What saving the edit does to wallet money, in words, or null when no wallet is involved
 * before or after, or nothing about the purchase money changed.
 */
function purchaseChange(
  asset: Asset,
  next: { price: number; date: string; accountId: string | null },
  accounts: Account[],
): string | null {
  const changed =
    next.accountId !== asset.accountId ||
    (next.price || null) !== asset.purchasePrice ||
    (next.date || null) !== asset.purchaseDate
  if (!changed || (!asset.accountId && !next.accountId)) return null

  const name = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'dompet terhapus'
  const recount = 'dan saldo dompet dihitung ulang.'
  if (!asset.accountId && next.accountId) {
    return `Uang ${formatRupiah(next.price)} dicatat keluar dari ${name(next.accountId)}, ${recount}`
  }
  const recorded = `Uang beli yang tercatat keluar dari ${name(asset.accountId ?? '')}`
  return next.accountId
    ? `${recorded} ikut diperbaiki, ${recount}`
    : `${recorded} dibatalkan, ${recount}`
}
