import { type Asset, assetChange, formatRupiah, ownedAssetsValue } from '@finance/shared'
import { ChevronRight, Package, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AssetForm } from '../components/AssetForm'
import { AssetChangeText, AssetStatusPill } from '../components/AssetVisuals'
import { CategoryBadge } from '../components/Badges'
import { ListSkeleton, LoadError } from '../components/QueryState'
import { Sheet } from '../components/Sheet'
import { HeaderIconButton, SubPageHeader } from '../components/SubPageHeader'
import {
  cardClass,
  columnsClass,
  primaryButtonClass,
  rightColumnClass,
  stickyColumnClass,
} from '../components/ui'
import { formatDate, formatShare, formatSignedRupiah } from '../lib/format'
import { useAccounts, useAssets } from '../lib/queries'

export function AssetsPage() {
  const assets = useAssets()
  const accounts = useAccounts()
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()

  const all = assets.data ?? []
  const owned = all.filter((a) => !a.release)
  const released = all.filter((a) => a.release)
  const total = ownedAssetsValue(all)
  // Only things with a purchase price can say how much they gained or lost.
  const priced = owned.filter((a) => a.purchasePrice !== null)
  const paid = priced.reduce((sum, a) => sum + (a.purchasePrice ?? 0), 0)
  const changed = priced.reduce((sum, a) => sum + (assetChange(a)?.amount ?? 0), 0)
  const failed = [assets, accounts].find((q) => q.isError)

  return (
    <>
      <SubPageHeader
        title="Aset"
        backTo="/"
        sidebarRoot
        action={
          <HeaderIconButton label="Tambah aset" onClick={() => setCreating(true)}>
            <Plus className="size-5" aria-hidden />
          </HeaderIconButton>
        }
      />

      {failed ? (
        <LoadError error={failed.error} onRetry={() => failed.refetch()} />
      ) : assets.isPending ? (
        <ListSkeleton rows={3} />
      ) : all.length === 0 ? (
        <div className={`mx-4 flex flex-col items-center px-6 py-10 text-center ${cardClass}`}>
          <span className="flex size-14 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400">
            <Package className="size-7" aria-hidden />
          </span>
          <p className="mt-4 font-semibold">Belum ada aset</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Catat barang berharga seperti HP, laptop, atau motor. Nilainya ikut dihitung di kekayaan
            bersih.
          </p>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className={`${primaryButtonClass} mt-5 w-auto px-6`}
          >
            Tambah aset
          </button>
        </div>
      ) : (
        <div className={columnsClass}>
          <div className={stickyColumnClass}>
            <section className={`mx-4 p-4 ${cardClass}`} aria-label="Ringkasan aset">
              <p className="text-sm text-slate-500 dark:text-slate-400">Total nilai aset</p>
              <p className="mt-1 text-2xl font-bold">{formatRupiah(total)}</p>
              <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
                <div className="min-w-0">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Dimiliki</dt>
                  <dd className="truncate font-semibold">{owned.length} barang</dd>
                </div>
                {paid > 0 && (
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Sejak dibeli</dt>
                    <dd className="truncate font-semibold tabular-nums">
                      {formatSignedRupiah(changed)}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {' '}
                        ({changed < 0 ? '−' : ''}
                        {formatShare(Math.abs(changed) / paid)})
                      </span>
                    </dd>
                  </div>
                )}
              </dl>
              <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Beli dan jual aset tidak dihitung sebagai pengeluaran atau pemasukan di laporan:
                uangnya cuma berubah bentuk.
              </p>
            </section>
          </div>

          <div className={rightColumnClass}>
            {owned.length > 0 ? (
              <AssetList title="Dimiliki" items={owned} />
            ) : (
              <p
                className={`mx-4 mt-6 p-5 text-center text-sm text-slate-500 dark:text-slate-400 ${cardClass}`}
              >
                Semua aset sudah dijual atau dilepas.
              </p>
            )}
            {released.length > 0 && (
              <details className="mt-6">
                <summary className="mx-4 cursor-pointer text-sm font-medium text-slate-500 dark:text-slate-400">
                  Sudah dijual / dilepas ({released.length})
                </summary>
                <AssetList items={released} />
              </details>
            )}
          </div>
        </div>
      )}

      <Sheet open={creating} onClose={() => setCreating(false)} title="Tambah aset">
        {creating && accounts.data && (
          <AssetForm
            asset={null}
            accounts={accounts.data}
            onDone={(saved) => {
              setCreating(false)
              navigate(`/aset/${saved.id}`)
            }}
          />
        )}
      </Sheet>
    </>
  )
}

function AssetList({ title, items }: { title?: string; items: Asset[] }) {
  return (
    <section className="mt-6">
      {title && <h2 className="mx-4 mb-2 font-semibold">{title}</h2>}
      <ul
        className={`mx-4 divide-y divide-slate-100 overflow-hidden dark:divide-slate-800 ${cardClass}`}
      >
        {items.map((asset) => (
          <li key={asset.id}>
            <Link
              to={`/aset/${asset.id}`}
              className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/50 dark:active:bg-slate-800"
            >
              <CategoryBadge icon={asset.icon} color={asset.color} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-medium">{asset.name}</span>
                  <AssetStatusPill asset={asset} />
                </span>
                <span className="block truncate text-xs">
                  <AssetSubline asset={asset} />
                </span>
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">
                {asset.release
                  ? asset.release.price !== null
                    ? formatRupiah(asset.release.price)
                    : '–'
                  : formatRupiah(asset.value)}
              </span>
              <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function AssetSubline({ asset }: { asset: Asset }) {
  const muted = 'text-slate-500 dark:text-slate-400'
  if (asset.release) {
    return <span className={muted}>{formatDate(asset.release.date)}</span>
  }
  if (asset.purchasePrice !== null) return <AssetChangeText asset={asset} />
  if (asset.purchaseDate)
    return <span className={muted}>Dibeli {formatDate(asset.purchaseDate)}</span>
  return <span className={muted}>{asset.note || 'Nilai perkiraan'}</span>
}
