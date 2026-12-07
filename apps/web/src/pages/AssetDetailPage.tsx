import { type Asset, formatRupiah } from '@finance/shared'
import { HandCoins, Pencil, RefreshCw, Trash2, Undo2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link, useParams } from 'react-router'
import { AssetForm } from '../components/AssetForm'
import { AssetReleaseForm, AssetValueForm } from '../components/AssetSheets'
import { AssetChangeText, AssetStatusPill } from '../components/AssetVisuals'
import { CategoryBadge } from '../components/Badges'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { ListSkeleton, LoadError } from '../components/QueryState'
import { Sheet } from '../components/Sheet'
import { HeaderIconButton, SubPageHeader } from '../components/SubPageHeader'
import {
  cardClass,
  columnsClass,
  primaryButtonClass,
  rightColumnClass,
  secondaryButtonClass,
} from '../components/ui'
import { errorMessage } from '../lib/errors'
import { formatDate } from '../lib/format'
import { useGoBack } from '../lib/navigation'
import { patchAsset, useAccounts, useAssets, useDeleteAsset, useUpdateAsset } from '../lib/queries'
import { toast, undoable } from '../lib/toast'

type SheetName = 'edit' | 'value' | 'release' | 'delete' | 'unrelease'

export function AssetDetailPage() {
  const { id = '' } = useParams()
  const goBack = useGoBack('/aset')
  const assets = useAssets()
  const accounts = useAccounts()
  const update = useUpdateAsset()
  const remove = useDeleteAsset()
  const [open, setOpen] = useState<SheetName | null>(null)

  const asset = assets.data?.find((a) => a.id === id)
  const failed = [assets, accounts].find((q) => q.isError)

  if (failed || !assets.data || !accounts.data || !asset) {
    return (
      <>
        <SubPageHeader title="Aset" backTo="/aset" />
        {failed ? (
          <LoadError error={failed.error} onRetry={() => failed.refetch()} />
        ) : assets.data && accounts.data ? (
          <p
            className={`mx-4 p-5 text-center text-sm text-slate-500 dark:text-slate-400 ${cardClass}`}
          >
            Aset ini tidak ditemukan, mungkin sudah dihapus.{' '}
            <Link to="/aset" className="font-medium text-emerald-600 underline">
              Kembali ke daftar
            </Link>
          </p>
        ) : (
          <ListSkeleton rows={3} />
        )}
      </>
    )
  }

  const walletName = (accountId: string) =>
    accounts.data.find((a) => a.id === accountId)?.name ?? 'Dompet terhapus'
  const release = asset.release
  const close = () => setOpen(null)

  return (
    <>
      <SubPageHeader
        title={asset.name}
        backTo="/aset"
        action={
          <>
            <HeaderIconButton label="Hapus aset" onClick={() => setOpen('delete')}>
              <Trash2 className="size-5" aria-hidden />
            </HeaderIconButton>
            <HeaderIconButton label="Ubah aset" onClick={() => setOpen('edit')}>
              <Pencil className="size-5" aria-hidden />
            </HeaderIconButton>
          </>
        }
      />

      {/* Desktop: the summary and actions on the left, the details on the right. */}
      <div className={columnsClass}>
        <div>
          <section className={`mx-4 p-5 ${cardClass}`} aria-label="Ringkasan aset">
            <div className="flex items-start justify-between gap-3">
              <CategoryBadge icon={asset.icon} color={asset.color} size="lg" />
              <AssetStatusPill asset={asset} />
            </div>
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              {release
                ? release.price !== null
                  ? 'Terjual seharga'
                  : 'Dilepas pada'
                : 'Nilai sekarang'}
            </p>
            <p className="text-3xl font-bold">
              {release
                ? release.price !== null
                  ? formatRupiah(release.price)
                  : formatDate(release.date)
                : formatRupiah(asset.value)}
            </p>
            <p className="mt-1 text-sm">
              <AssetChangeText asset={asset} suffix=" dari harga beli" />
            </p>
            {!release && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Ikut dihitung di kekayaan bersih.
              </p>
            )}
          </section>

          {release ? (
            <div className="mx-4 mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setOpen('release')}
                className={secondaryButtonClass}
              >
                <Pencil className="size-4" aria-hidden />
                Ubah
              </button>
              <button
                type="button"
                onClick={() => setOpen('unrelease')}
                className={secondaryButtonClass}
              >
                <Undo2 className="size-4" aria-hidden />
                Masih dimiliki
              </button>
            </div>
          ) : (
            <div className="mx-4 mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setOpen('value')} className={primaryButtonClass}>
                <RefreshCw className="size-4" aria-hidden />
                Perbarui nilai
              </button>
              <button
                type="button"
                onClick={() => setOpen('release')}
                className={secondaryButtonClass}
              >
                <HandCoins className="size-4" aria-hidden />
                Jual / lepas
              </button>
            </div>
          )}
        </div>

        <div className={rightColumnClass}>
          <section className="mt-6" aria-labelledby="asset-details">
            <h2 id="asset-details" className="mx-4 mb-2 font-semibold">
              Rincian
            </h2>
            <dl
              className={`mx-4 divide-y divide-slate-100 overflow-hidden text-sm dark:divide-slate-800 ${cardClass}`}
            >
              {release && <Row label="Nilai terakhir">{formatRupiah(asset.value)}</Row>}
              <Row label="Harga beli">
                {asset.purchasePrice !== null ? formatRupiah(asset.purchasePrice) : 'Tidak dicatat'}
              </Row>
              {asset.purchaseDate && (
                <Row label="Tanggal beli">{formatDate(asset.purchaseDate)}</Row>
              )}
              <Row label="Dibayar dari">
                {asset.accountId ? walletName(asset.accountId) : 'Tidak dari dompet'}
              </Row>
              {release && (
                <>
                  <Row label={release.price !== null ? 'Tanggal jual' : 'Tanggal dilepas'}>
                    {formatDate(release.date)}
                  </Row>
                  {release.price !== null && (
                    <Row label="Uangnya masuk ke">
                      {release.accountId ? walletName(release.accountId) : 'Tidak ke dompet'}
                    </Row>
                  )}
                </>
              )}
              {asset.note && <Row label="Catatan">{asset.note}</Row>}
            </dl>
            <p className="mx-4 mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Uang beli dan jual yang tercatat di dompet muncul di Transaksi sebagai “Beli aset” dan
              “Jual aset”, tapi tidak dihitung sebagai pengeluaran atau pemasukan di laporan.
            </p>
          </section>
        </div>
      </div>

      <Sheet open={open === 'edit'} onClose={close} title="Ubah aset">
        {open === 'edit' && (
          <AssetForm
            asset={asset}
            accounts={accounts.data}
            onDone={close}
            onDelete={() => setOpen('delete')}
          />
        )}
      </Sheet>

      <Sheet open={open === 'value'} onClose={close} title="Perbarui nilai">
        {open === 'value' && <AssetValueForm asset={asset} onDone={close} />}
      </Sheet>

      <Sheet
        open={open === 'release'}
        onClose={close}
        title={release ? 'Ubah penjualan' : 'Jual / lepas'}
      >
        {open === 'release' && (
          <AssetReleaseForm asset={asset} accounts={accounts.data} onDone={close} />
        )}
      </Sheet>

      <ConfirmSheet
        open={open === 'unrelease'}
        title="Masih dimiliki?"
        message={unreleaseMessage(asset, walletName)}
        confirmLabel="Ya, masih dimiliki"
        pending={update.isPending}
        error={update.error ? errorMessage(update.error) : null}
        onConfirm={() =>
          update.mutate(
            { id: asset.id, release: null },
            {
              onSuccess: () => {
                undoable(`"${asset.name}" dimiliki lagi`, () => patchAsset(asset.id, { release }))
                close()
              },
            },
          )
        }
        onClose={() => {
          close()
          update.reset()
        }}
      />

      <ConfirmSheet
        open={open === 'delete'}
        title="Hapus aset ini?"
        message={deleteMessage(asset, walletName)}
        confirmLabel="Hapus"
        pending={remove.isPending}
        error={remove.error ? errorMessage(remove.error) : null}
        onConfirm={() =>
          remove.mutate(asset.id, {
            onSuccess: () => {
              toast(`Aset "${asset.name}" dihapus`)
              goBack()
            },
          })
        }
        onClose={() => {
          close()
          remove.reset()
        }}
      />
    </>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  )
}

/** Spell out what a delete does to wallets and net worth, so nothing changes by surprise. */
function deleteMessage(asset: Asset, walletName: (id: string) => string): string {
  const { release } = asset
  return [
    `"${asset.name}" akan dihapus permanen.`,
    asset.accountId &&
      asset.purchasePrice !== null &&
      `Uang beli ${formatRupiah(asset.purchasePrice)} kembali ke ${walletName(asset.accountId)}.`,
    release?.accountId &&
      release.price !== null &&
      `Uang jual ${formatRupiah(release.price)} ditarik lagi dari ${walletName(release.accountId)}.`,
    !release && `Nilainya ${formatRupiah(asset.value)} hilang dari kekayaan bersih.`,
    !release &&
      'Kalau barangnya sudah dijual atau tidak dimiliki lagi, pakai Jual / lepas supaya riwayatnya tetap ada.',
  ]
    .filter(Boolean)
    .join(' ')
}

function unreleaseMessage(asset: Asset, walletName: (id: string) => string): string {
  const { release } = asset
  const what = release?.price !== null ? 'Catatan terjual' : 'Catatan dilepas'
  return [
    `${what} "${asset.name}" dibatalkan dan nilainya ${formatRupiah(asset.value)} dihitung lagi di kekayaan bersih.`,
    release?.accountId &&
      release.price !== null &&
      `Uang jual ${formatRupiah(release.price)} ditarik lagi dari ${walletName(release.accountId)}.`,
  ]
    .filter(Boolean)
    .join(' ')
}
