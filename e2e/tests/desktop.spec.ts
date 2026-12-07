import type { Locator, Page } from '@playwright/test'
import { expect, openApp, test } from './helpers'

// A laptop screen with a mouse, instead of the phone the other specs use.
test.use({
  viewport: { width: 1440, height: 900 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
})

const sidebar = (page: Page) => page.locator('[data-side-nav]')
const sideLink = (page: Page, name: string) =>
  sidebar(page).getByRole('link', { name, exact: true })

async function expectNoSidewaysScroll(page: Page, where: string) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  expect(scroll, `${where} scrolls sideways`).toBeLessThanOrEqual(client)
}

async function box(locator: Locator) {
  await expect(locator).toBeVisible() // right after a click the page may still be coming in
  const b = await locator.boundingBox()
  if (!b) throw new Error('not on screen')
  return b
}

test('a sidebar takes the place of the tab bar', async ({ page }) => {
  await openApp(page)
  await expect(sidebar(page)).toBeVisible()
  await expect(page.locator('[data-bottom-nav]')).toBeHidden()
  await expect(sideLink(page, 'Beranda')).toHaveAttribute('aria-current', 'page')

  await sideLink(page, 'Transaksi').click()
  await expect(page.getByRole('heading', { name: 'Transaksi', level: 1 })).toBeVisible()
  await expect(sideLink(page, 'Transaksi')).toHaveAttribute('aria-current', 'page')
  await expect(sideLink(page, 'Beranda')).not.toHaveAttribute('aria-current', 'page')

  // Laporan is a top level here: in the sidebar, without a back arrow.
  await sideLink(page, 'Laporan').click()
  await expect(page.getByRole('heading', { name: 'Laporan', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Kembali' })).toBeHidden()

  await sidebar(page).getByRole('link', { name: 'Pengaturan akun' }).click()
  await expect(page.getByRole('heading', { name: 'Pengaturan', level: 1 })).toBeVisible()
  await expect(sidebar(page).getByRole('link', { name: 'Pengaturan akun' })).toHaveAttribute(
    'aria-current',
    'page',
  )
})

test('"Catat transaksi" opens the form straight away, and the sidebar stays', async ({ page }) => {
  await openApp(page)
  await sidebar(page).getByRole('link', { name: 'Catat transaksi' }).click()
  await expect(page.locator('#amount')).toBeFocused()
  await page.locator('#amount').pressSequentially('25000')
  await expect(page.locator('#amount')).toHaveValue('25.000')
  await expect(page.getByRole('radio', { name: 'Pengeluaran' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(sidebar(page)).toBeVisible()
  await expect(page.locator('[data-bottom-nav]')).toHaveCount(0)
})

test('wide pages sit in two columns, and nothing scrolls sideways', async ({ page }) => {
  await openApp(page)
  // Home: the money on the left, the month's spending and transactions on the right.
  const worth = await box(page.getByRole('region', { name: 'Kekayaan bersih' }))
  const recent = await box(page.getByRole('heading', { name: 'Transaksi terakhir' }))
  expect(recent.x).toBeGreaterThan(worth.x + worth.width)
  await expectNoSidewaysScroll(page, 'Beranda')

  for (const name of ['Transaksi', 'Laporan', 'Tabungan', 'Hutang & Piutang']) {
    await sideLink(page, name).click()
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
    await expectNoSidewaysScroll(page, name)
  }

  // A detail page: the summary on the left, its history on the right.
  await page.getByRole('link', { name: /Kakak/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Kakak', level: 1 })).toBeVisible()
  // Exact: the list behind it has a "Ringkasan hutang dan piutang" that is on its way out.
  const summary = await box(page.getByRole('region', { name: 'Ringkasan', exact: true }))
  const history = await box(page.getByRole('heading', { name: 'Riwayat' }))
  expect(history.x).toBeGreaterThan(summary.x + summary.width)
  await expectNoSidewaysScroll(page, 'Detail hutang')
})

test('a smaller laptop keeps the sidebar with one column; a tablet gets the tab bar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 })
  await openApp(page)
  await expect(sidebar(page)).toBeVisible()
  const worth = await box(page.getByRole('region', { name: 'Kekayaan bersih' }))
  const recent = await box(page.getByRole('heading', { name: 'Transaksi terakhir' }))
  expect(recent.y).toBeGreaterThan(worth.y + worth.height)
  await expectNoSidewaysScroll(page, 'Beranda 1100')

  await page.setViewportSize({ width: 900, height: 1000 })
  await expect(sidebar(page)).toBeHidden()
  await expect(page.locator('[data-bottom-nav]')).toBeVisible()
  await expectNoSidewaysScroll(page, 'Beranda 900')
})
