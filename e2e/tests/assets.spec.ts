import type { Page } from '@playwright/test'
import { expect, goTo, netWorth, openApp, test } from './helpers'

/** Assets ("aset"): things owned that count in net worth, bought and sold with or without a wallet. */

async function openAssets(page: Page) {
  await goTo(page, 'Beranda')
  await page.getByRole('link', { name: /^Aset/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Aset', exact: true })).toBeVisible()
}

async function worthNow(page: Page) {
  await goTo(page, 'Beranda')
  return netWorth(page)
}

/** The month's totals on the Transaksi tab: what reports count. */
async function monthTotals(page: Page) {
  await goTo(page, 'Transaksi')
  const summary = page.getByRole('region', { name: 'Ringkasan' })
  await expect(summary).toBeVisible()
  return summary.locator('dd').allTextContents()
}

test('buying from a wallet and selling into one moves money but not the month totals', async ({
  page,
}) => {
  await openApp(page)
  const worth = await netWorth(page)
  const totals = await monthTotals(page)

  await openAssets(page)
  await page.getByRole('button', { name: 'Tambah aset' }).click()
  const form = page.getByRole('dialog', { name: 'Tambah aset' })
  await form.getByLabel('Nama barang').fill('Kamera')
  await form.locator('#asset-price').fill('2000000')
  await form.getByRole('button', { name: /Tunai/ }).click()
  // Paying from a wallet needs a day: today is filled in.
  await expect(form.getByLabel(/Tanggal beli/)).not.toHaveValue('')
  await expect(form.locator('#asset-value')).toHaveValue('2.000.000')
  await expect(form).toContainText('Tidak dihitung sebagai pengeluaran')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('heading', { name: 'Kamera' })).toBeVisible()

  // Money became a thing: net worth and the month's totals stay put.
  expect(await worthNow(page)).toBe(worth)
  expect(await monthTotals(page)).toEqual(totals)

  // Its purchase shows in the list and leads back to the asset.
  await page.getByRole('link', { name: /Beli Kamera/ }).click()
  await expect(page.getByRole('heading', { name: 'Kamera' })).toBeVisible()

  await page.getByRole('button', { name: 'Jual / lepas' }).click()
  const sale = page.getByRole('dialog', { name: 'Jual / lepas' })
  await sale.locator('#asset-sale-price').fill('1500000')
  await expect(sale.getByRole('button', { name: /Tunai/ })).toHaveAttribute('aria-pressed', 'true')
  await sale.getByRole('button', { name: 'Catat terjual' }).click()
  await expect(page.getByRole('region', { name: 'Ringkasan aset' })).toContainText('Terjual')

  // Sold for 500rb less than it was worth.
  expect(await worthNow(page)).toBe(worth - 500_000)
  expect(await monthTotals(page)).toEqual(totals)
  await expect(page.getByRole('link', { name: /Jual Kamera/ })).toContainText('Rp 1.500.000')

  // Not sold after all: the money leaves the wallet again and the camera counts once more.
  await page.getByRole('link', { name: /Jual Kamera/ }).click()
  await page.getByRole('button', { name: 'Masih dimiliki' }).click()
  const confirm = page.getByRole('dialog', { name: 'Masih dimiliki?' })
  await expect(confirm).toContainText('Uang jual Rp 1.500.000 ditarik lagi dari Tunai')
  await confirm.getByRole('button', { name: 'Ya, masih dimiliki' }).click()
  await expect(page.getByRole('button', { name: 'Perbarui nilai' })).toBeVisible()
  expect(await worthNow(page)).toBe(worth)
})

test('something owned before moves no money; its value, letting it go and deleting it', async ({
  page,
}) => {
  await openApp(page)
  const worth = await netWorth(page)

  await openAssets(page)
  await page.getByRole('button', { name: 'Tambah aset' }).click()
  const form = page.getByRole('dialog', { name: 'Tambah aset' })
  await form.getByLabel('Nama barang').fill('Sepeda')
  await expect(form.getByRole('button', { name: 'Tidak dari dompet' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await form.locator('#asset-value').fill('1000000')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('heading', { name: 'Sepeda' })).toBeVisible()
  await page.getByRole('button', { name: 'Perbarui nilai' }).click()
  const valueSheet = page.getByRole('dialog', { name: 'Perbarui nilai' })
  await valueSheet.locator('#asset-new-value').fill('800000')
  await valueSheet.getByRole('button', { name: 'Simpan nilai' }).click()
  const summary = page.getByRole('region', { name: 'Ringkasan aset' })
  await expect(summary).toContainText('Rp 800.000')
  await page.getByRole('button', { name: 'Urungkan' }).click()
  await expect(summary).toContainText('Rp 1.000.000')

  await page.getByRole('button', { name: 'Jual / lepas' }).click()
  const release = page.getByRole('dialog', { name: 'Jual / lepas' })
  await release.getByRole('radio', { name: 'Dilepas' }).click()
  await expect(release.locator('#asset-sale-price')).toHaveCount(0)
  await release.getByRole('button', { name: 'Catat dilepas' }).click()
  await expect(page.getByRole('region', { name: 'Ringkasan aset' })).toContainText('Dilepas')

  await page.getByRole('button', { name: 'Masih dimiliki' }).click()
  await page.getByRole('button', { name: 'Ya, masih dimiliki' }).click()
  await expect(page.getByRole('button', { name: 'Perbarui nilai' })).toBeVisible()
  expect(await worthNow(page)).toBe(worth + 1_000_000)

  await openAssets(page)
  await page.getByRole('link', { name: /Sepeda/ }).click()
  await page.getByRole('button', { name: 'Hapus aset' }).click()
  await expect(page.getByRole('dialog', { name: 'Hapus aset ini?' })).toContainText(
    'hilang dari kekayaan bersih',
  )
  await page.getByRole('button', { name: 'Hapus', exact: true }).click()
  await expect(page.getByRole('link', { name: /Sepeda/ })).toHaveCount(0)
  expect(await worthNow(page)).toBe(worth)
})
