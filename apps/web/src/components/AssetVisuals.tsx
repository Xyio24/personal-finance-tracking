import { type Asset, assetChange, formatRupiah } from '@finance/shared'
import { HandCoins, TrendingDown, TrendingUp, Unlink } from 'lucide-react'
import { formatShare } from '../lib/format'

/** Sold or let go, as an icon plus words. Assets still owned show no pill. */
export function AssetStatusPill({ asset }: { asset: Pick<Asset, 'release'> }) {
  if (!asset.release) return null
  const sold = asset.release.price !== null
  const Icon = sold ? HandCoins : Unlink
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        sold
          ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300'
          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
      }`}
    >
      <Icon className="size-3.5" aria-hidden />
      {sold ? 'Terjual' : 'Dilepas'}
    </span>
  )
}

/**
 * "Turun Rp 4.500.000 (41%)" against the purchase price, with an arrow so the direction is not
 * told by color alone. Nothing when there is no purchase price to compare with.
 */
export function AssetChangeText({
  asset,
  suffix = '',
}: {
  asset: Pick<Asset, 'value' | 'purchasePrice' | 'release'>
  /** e.g. " dari harga beli" */
  suffix?: string
}) {
  const change = assetChange(asset)
  if (!change) return null
  if (change.amount === 0) {
    return <span className="text-slate-500 dark:text-slate-400">Sama dengan harga beli</span>
  }
  const up = change.amount > 0
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <span
      className={`inline-flex items-center gap-1 ${up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {up ? 'Naik' : 'Turun'} {formatRupiah(Math.abs(change.amount))} (
      {formatShare(Math.abs(change.ratio))}){suffix}
    </span>
  )
}
