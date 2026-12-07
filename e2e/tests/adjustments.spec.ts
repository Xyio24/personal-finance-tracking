import type { Page } from '@playwright/test'
import { expect, goTo, netWorth, openApp, rupiah, test } from './helpers'

/** "Sesuaikan saldo": matching a wallet to what it really holds. */

async function walletBalance(page: Page, name: string) {
  const amount = page
    .getByRole('region', { name: `Saldo ${name}` })
    .locator('p')
    .nth(1)
  await expect(amount).toHaveText(/Rp/)
  return rupiah((await amount.textContent()) ?? '')
}

/** The month's totals on the Transaksi tab: what reports count. */
async function monthTotals(page: Page) {
  const summary = page.getByRole('region', { name: 'Ringkasan' })
  await expect(summary).toBeVisible()
  return summary.locator('dd').allTextContents()
}

test('forgotten spending becomes "Tak tercatat" and can be undone', async ({ page }) => {
  await openApp(page)
  const worth = await netWorth(page)
  await page.getByRole('link', { name: /Tunai/ }).first().click()
  const before = await walletBalance(page, 'Tunai')

  await page.getByRole('button', { name: 'Sesuaikan', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Sesuaikan saldo' })
  await expect(sheet.locator('#adjust-balance')).toBeFocused()
  await page.keyboard.type(String(before - 25_000))
  await expect(sheet).toContainText('Selisih −Rp 25.000')
  await expect(sheet.getByRole('radio', { name: 'Lupa dicatat' })).toBeChecked()
  await expect(sheet).toContainText('pengeluaran “Tak tercatat”')
  await sheet.getByRole('button', { name: 'Sesuaikan saldo' }).click()

  await expect.poll(() => walletBalance(page, 'Tunai')).toBe(before - 25_000)
  const row = page.getByRole('link', { name: /Tak tercatat/ })
  await expect(row).toContainText('−Rp 25.000')

  await page.getByRole('button', { name: 'Urungkan' }).click()
  await expect.poll(() => walletBalance(page, 'Tunai')).toBe(before)
  await expect(row).toHaveCount(0)
  await goTo(page, 'Beranda')
  await expect.poll(() => netWorth(page)).toBe(worth)
})

test('a correction fixes the balance without touching the totals, and can be edited', async ({
  page,
}) => {
  await openApp(page)
  await goTo(page, 'Transaksi')
  const totals = await monthTotals(page)

  // From the wallet settings this time.
  await page.getByRole('link', { name: 'Pengaturan akun' }).first().click()
  await page.getByRole('link', { name: /Tunai, rekening bank, e-wallet/ }).click()
  await page.getByRole('button', { name: /GoPay/ }).click()
  await page.getByRole('button', { name: 'Sesuaikan', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Sesuaikan saldo' })
  await page.keyboard.type('1000000')
  await sheet.getByRole('radio', { name: 'Koreksi saja' }).click()
  await expect(sheet).toContainText('tanpa masuk laporan')
  await sheet.getByRole('button', { name: 'Sesuaikan saldo' }).click()
  // Both sheets close; the list shows the new balance.
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /GoPay/ })).toContainText('Rp 1.000.000')

  await page.getByRole('button', { name: 'Kembali' }).first().click()
  await goTo(page, 'Transaksi')
  expect(await monthTotals(page)).toEqual(totals)

  // Open the correction: it edits like an entry, with a direction instead of a category.
  await page.getByRole('link', { name: /Koreksi saldo/ }).click()
  await expect(page.getByRole('heading', { name: 'Ubah koreksi saldo' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Tambah saldo' })).toBeChecked()
  await page.getByRole('radio', { name: 'Kurangi saldo' }).click()
  await page.getByRole('button', { name: 'Simpan' }).click()

  await expect(page.getByRole('link', { name: /Koreksi saldo/ })).toContainText('−Rp')
  expect(await monthTotals(page)).toEqual(totals)
})
