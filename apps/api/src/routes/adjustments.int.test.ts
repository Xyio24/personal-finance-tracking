import type { Account, Category, MonthlyTotal, Transaction } from '@finance/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetDatabase, signIn, type TestClient } from '../test/helpers'

beforeEach(resetDatabase)

async function wallet(client: TestClient, initialBalance = 1_000_000) {
  const { body } = await client.post<Account>('/accounts', {
    name: 'Dompet',
    type: 'cash',
    initialBalance,
  })
  return body
}

const balanceOf = async (client: TestClient, id: string) =>
  (await client.get<Account[]>('/accounts')).body.find((a) => a.id === id)?.balance

const adjust = (client: TestClient, id: string, body: Record<string, unknown>) =>
  client.post<Transaction>(`/accounts/${id}/adjustments`, {
    mode: 'unrecorded',
    date: '2026-12-05',
    ...body,
  })

describe('balance adjustments ("Sesuaikan saldo")', () => {
  it('records forgotten spending as an expense in "Tak tercatat", counted in reports', async () => {
    const owner = await signIn()
    const account = await wallet(owner)

    const res = await adjust(owner, account.id, { balance: 820_000, note: 'parkir dll' })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      type: 'expense',
      amount: 180_000,
      accountId: account.id,
      date: '2026-12-05',
      note: 'parkir dll',
    })
    expect(await balanceOf(owner, account.id)).toBe(820_000)

    const { body: categories } = await owner.get<Category[]>('/categories')
    const unrecorded = categories.find((c) => c.id === res.body.categoryId)
    expect(unrecorded).toMatchObject({ name: 'Tak tercatat', type: 'expense', icon: 'circle-help' })

    const report = await owner.get<MonthlyTotal[]>('/reports/monthly?from=2026-12&to=2026-12')
    expect(report.body).toEqual([{ month: '2026-12', income: 0, expense: 180_000 }])
  })

  it('reuses the category, even renamed, and keeps one per type', async () => {
    const owner = await signIn()
    const account = await wallet(owner)

    const first = await adjust(owner, account.id, { balance: 900_000 })
    await owner.patch(`/categories/${first.body.categoryId}`, { name: 'Bocor halus' })
    const second = await adjust(owner, account.id, { balance: 850_000 })
    expect(second.body.categoryId).toBe(first.body.categoryId)

    const income = await adjust(owner, account.id, { balance: 1_000_000 })
    expect(income.body).toMatchObject({ type: 'income', amount: 150_000 })
    expect(income.body.categoryId).not.toBe(first.body.categoryId)

    const { body: categories } = await owner.get<Category[]>('/categories')
    expect(categories.map((c) => [c.name, c.type]).sort()).toEqual([
      ['Bocor halus', 'expense'],
      ['Tak tercatat', 'income'],
    ])
  })

  it('creates the category only once when two adjustments race', async () => {
    const owner = await signIn()
    const a = await wallet(owner)
    const b = await wallet(owner)
    const [one, two] = await Promise.all([
      adjust(owner, a.id, { balance: 10 }),
      adjust(owner, b.id, { balance: 20 }),
    ])
    expect(one.body.categoryId).toBe(two.body.categoryId)
    expect((await owner.get<Category[]>('/categories')).body).toHaveLength(1)
  })

  it('corrects without income or expense ("Koreksi saja")', async () => {
    const owner = await signIn()
    const account = await wallet(owner, 500_000)

    const up = await adjust(owner, account.id, { balance: 520_000, mode: 'correction' })
    expect(up.body).toMatchObject({ type: 'adjustment_in', amount: 20_000, categoryId: null })
    const down = await adjust(owner, account.id, { balance: -15_000, mode: 'correction' })
    expect(down.body).toMatchObject({ type: 'adjustment_out', amount: 535_000 })
    expect(await balanceOf(owner, account.id)).toBe(-15_000)

    const report = await owner.get<MonthlyTotal[]>('/reports/monthly?from=2026-12&to=2026-12')
    expect(report.body).toEqual([{ month: '2026-12', income: 0, expense: 0 }])
    expect((await owner.get<Category[]>('/categories')).body).toHaveLength(0)
  })

  it('lets a correction be edited, deleted and recorded directly like any transaction', async () => {
    const owner = await signIn()
    const account = await wallet(owner)
    const { body: made } = await adjust(owner, account.id, {
      balance: 1_100_000,
      mode: 'correction',
    })

    const edited = await owner.put<Transaction>(`/transactions/${made.id}`, {
      type: 'adjustment_out',
      amount: 40_000,
      accountId: account.id,
      date: '2026-12-04',
    })
    expect(edited.status).toBe(200)
    expect(await balanceOf(owner, account.id)).toBe(960_000)

    expect((await owner.del(`/transactions/${made.id}`)).status).toBe(204)
    expect(await balanceOf(owner, account.id)).toBe(1_000_000)

    // Undo of a delete records it again through the normal endpoint.
    const again = await owner.post<Transaction>('/transactions', {
      type: 'adjustment_in',
      amount: 5_000,
      accountId: account.id,
      date: '2026-12-04',
    })
    expect(again.status).toBe(201)
    expect(await balanceOf(owner, account.id)).toBe(1_005_000)
  })

  it('refuses when nothing differs, for archived and foreign wallets, and bad input', async () => {
    const owner = await signIn()
    const other = await signIn('second@example.com')
    const account = await wallet(owner)

    expect((await adjust(owner, account.id, { balance: 1_000_000 })).body).toEqual({
      error: 'no_difference',
    })
    expect((await adjust(other, account.id, { balance: 5 })).status).toBe(404)
    expect((await adjust(owner, account.id, { balance: 5, mode: 'guess' })).status).toBe(400)
    expect((await adjust(owner, account.id, { balance: 5, date: 'kemarin' })).status).toBe(400)

    await owner.patch(`/accounts/${account.id}`, { archived: true })
    expect((await adjust(owner, account.id, { balance: 5 })).body).toEqual({
      error: 'archived_account',
    })
  })

  it('refuses a difference above the amount limit', async () => {
    const owner = await signIn()
    const account = await wallet(owner, -900_000_000_000)
    const res = await adjust(owner, account.id, { balance: 900_000_000_000 })
    expect(res.body).toEqual({ error: 'adjustment_too_large' })
  })
})
