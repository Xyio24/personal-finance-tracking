import type { Account, Asset, MonthlyTotal, Transaction } from '@finance/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetDatabase, signIn, type TestClient } from '../test/helpers'

beforeEach(resetDatabase)

async function wallet(client: TestClient, name = 'BCA', initialBalance = 20_000_000) {
  const { body } = await client.post<Account>('/accounts', { name, type: 'bank', initialBalance })
  return body
}

const balanceOf = async (client: TestClient, id: string) =>
  (await client.get<Account[]>('/accounts')).body.find((a) => a.id === id)?.balance

const movesOf = async (client: TestClient, month: string, assetId: string) =>
  (await client.get<Transaction[]>(`/transactions?month=${month}`)).body.filter(
    (t) => t.assetId === assetId,
  )

const laptop = {
  name: 'Laptop kerja',
  icon: 'laptop',
  color: 'slate',
  value: 15_000_000,
  purchasePrice: 15_000_000,
  purchaseDate: '2026-12-02',
  note: null,
}

describe('assets API', () => {
  it('buys an asset from a wallet: the money leaves it, but not as an expense', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)

    const res = await owner.post<Asset>('/assets', { ...laptop, accountId: bca.id })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ ...laptop, accountId: bca.id, release: null })
    expect(await balanceOf(owner, bca.id)).toBe(5_000_000)

    expect(await movesOf(owner, '2026-12', res.body.id)).toMatchObject([
      { type: 'asset_buy', amount: 15_000_000, accountId: bca.id, date: '2026-12-02' },
    ])
    const report = await owner.get<MonthlyTotal[]>('/reports/monthly?from=2026-12&to=2026-12')
    expect(report.body).toEqual([{ month: '2026-12', income: 0, expense: 0 }])
  })

  it('records something already owned without touching any wallet', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)
    const res = await owner.post<Asset>('/assets', {
      ...laptop,
      purchasePrice: null,
      purchaseDate: null,
      value: 4_000_000,
      accountId: null,
    })
    expect(res.status).toBe(201)
    expect(await balanceOf(owner, bca.id)).toBe(20_000_000)
    expect(await movesOf(owner, '2026-12', res.body.id)).toEqual([])
  })

  it('needs the price and date of a purchase paid from a wallet, now and after edits', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)
    const missing = await owner.post('/assets', {
      ...laptop,
      purchaseDate: null,
      accountId: bca.id,
    })
    expect(missing.status).toBe(400)

    const { body: asset } = await owner.post<Asset>('/assets', { ...laptop, accountId: bca.id })
    const cleared = await owner.patch(`/assets/${asset.id}`, { purchasePrice: null })
    expect(cleared.body).toEqual({ error: 'asset_purchase_missing' })
    // Dropping the wallet in the same change is fine.
    const both = await owner.patch<Asset>(`/assets/${asset.id}`, {
      purchasePrice: null,
      accountId: null,
    })
    expect(both.body).toMatchObject({ purchasePrice: null, accountId: null })
    expect(await balanceOf(owner, bca.id)).toBe(20_000_000)
  })

  it('keeps the purchase move in step with the price, date and wallet', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)
    const gopay = await wallet(owner, 'GoPay', 1_000_000)
    const { body: asset } = await owner.post<Asset>('/assets', { ...laptop, accountId: null })

    await owner.patch(`/assets/${asset.id}`, { accountId: bca.id })
    expect(await balanceOf(owner, bca.id)).toBe(5_000_000)

    const moved = await owner.patch<Asset>(`/assets/${asset.id}`, {
      accountId: gopay.id,
      purchasePrice: 900_000,
      purchaseDate: '2026-12-03',
    })
    expect(moved.body).toMatchObject({ accountId: gopay.id, purchasePrice: 900_000 })
    expect(await balanceOf(owner, bca.id)).toBe(20_000_000)
    expect(await balanceOf(owner, gopay.id)).toBe(100_000)
    expect(await movesOf(owner, '2026-12', asset.id)).toMatchObject([
      { type: 'asset_buy', amount: 900_000, accountId: gopay.id, date: '2026-12-03' },
    ])

    // Updating the value alone leaves the money alone.
    const revalued = await owner.patch<Asset>(`/assets/${asset.id}`, { value: 600_000 })
    expect(revalued.body.value).toBe(600_000)
    expect(await balanceOf(owner, gopay.id)).toBe(100_000)
  })

  it('sells into a wallet, lets go without money, and undoes a sale', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)
    const { body: asset } = await owner.post<Asset>('/assets', { ...laptop, accountId: bca.id })

    const sold = await owner.patch<Asset>(`/assets/${asset.id}`, {
      release: { date: '2026-12-06', price: 11_000_000, accountId: bca.id },
    })
    expect(sold.body.release).toEqual({ date: '2026-12-06', price: 11_000_000, accountId: bca.id })
    expect(await balanceOf(owner, bca.id)).toBe(16_000_000)

    const givenAway = await owner.patch<Asset>(`/assets/${asset.id}`, {
      release: { date: '2026-12-06', price: null, accountId: null },
    })
    expect(givenAway.body.release).toEqual({ date: '2026-12-06', price: null, accountId: null })
    expect(await balanceOf(owner, bca.id)).toBe(5_000_000)

    await owner.patch(`/assets/${asset.id}`, {
      release: { date: '2026-12-06', price: 9_000_000, accountId: bca.id },
    })
    const undone = await owner.patch<Asset>(`/assets/${asset.id}`, { release: null })
    expect(undone.body.release).toBeNull()
    expect(await balanceOf(owner, bca.id)).toBe(5_000_000)
    expect((await movesOf(owner, '2026-12', asset.id)).map((t) => t.type)).toEqual(['asset_buy'])
  })

  it('refuses to change asset moves through /api/transactions', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)
    const { body: asset } = await owner.post<Asset>('/assets', { ...laptop, accountId: bca.id })
    const [move] = await movesOf(owner, '2026-12', asset.id)

    expect((await owner.del(`/transactions/${move?.id}`)).body).toEqual({
      error: 'managed_by_asset',
    })
    const put = await owner.put(`/transactions/${move?.id}`, {
      type: 'adjustment_out',
      amount: 1,
      accountId: bca.id,
      date: '2026-12-02',
    })
    expect(put.body).toEqual({ error: 'managed_by_asset' })
    const post = await owner.post('/transactions', {
      type: 'asset_buy',
      amount: 1,
      accountId: bca.id,
      assetId: asset.id,
      date: '2026-12-02',
    })
    expect(post.status).toBe(400)
  })

  it('deletes an asset with its moves, and wallets follow', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)
    const { body: asset } = await owner.post<Asset>('/assets', { ...laptop, accountId: bca.id })
    await owner.patch(`/assets/${asset.id}`, {
      release: { date: '2026-12-06', price: 2_000_000, accountId: bca.id },
    })

    expect((await owner.del(`/assets/${asset.id}`)).status).toBe(204)
    expect((await owner.get<Asset[]>('/assets')).body).toEqual([])
    expect(await balanceOf(owner, bca.id)).toBe(20_000_000)
  })

  it('keeps assets private and refuses archived or foreign wallets', async () => {
    const owner = await signIn()
    const other = await signIn('second@example.com')
    const bca = await wallet(owner)
    const { body: asset } = await owner.post<Asset>('/assets', { ...laptop, accountId: null })

    expect((await other.get<Asset[]>('/assets')).body).toEqual([])
    expect((await other.patch(`/assets/${asset.id}`, { value: 1 })).status).toBe(404)
    expect((await other.del(`/assets/${asset.id}`)).status).toBe(404)
    const foreign = await other.post('/assets', { ...laptop, accountId: bca.id })
    expect(foreign.body).toEqual({ error: 'invalid_account' })

    await owner.patch(`/accounts/${bca.id}`, { archived: true })
    const archived = await owner.patch(`/assets/${asset.id}`, { accountId: bca.id })
    expect(archived.body).toEqual({ error: 'archived_account' })
  })

  it('is found by name in search and named in the export', async () => {
    const owner = await signIn()
    const bca = await wallet(owner)
    await owner.post<Asset>('/assets', { ...laptop, accountId: bca.id })

    const found = await owner.get<Transaction[]>('/transactions?q=laptop')
    expect(found.body.map((t) => t.type)).toEqual(['asset_buy'])

    const csv = await (await owner.download('/export/transactions.csv')).text()
    expect(csv).toContain('2026-12-02,Beli aset,15000000,BCA,,,,,Laptop kerja,')
  })
})
