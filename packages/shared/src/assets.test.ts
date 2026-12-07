import { describe, expect, it } from 'vitest'
import {
  assetChange,
  assetInputSchema,
  assetReleaseSchema,
  assetUpdateSchema,
  ownedAssetsValue,
} from './assets'
import { computeBalances, summarize } from './balances'

const laptop = {
  name: 'Laptop',
  icon: 'laptop',
  color: 'slate',
  value: 9_000_000,
  purchasePrice: 15_000_000,
  purchaseDate: '2025-01-10',
  accountId: '6b0f8c3e-2b47-4d4f-9a55-0f3f6d1e2a11',
}

describe('assetInputSchema', () => {
  it('accepts an asset bought from a wallet, or one already owned', () => {
    expect(assetInputSchema.safeParse(laptop).success).toBe(true)
    const owned = { ...laptop, purchasePrice: null, purchaseDate: null, accountId: null }
    expect(assetInputSchema.safeParse(owned).success).toBe(true)
  })

  it('needs the price and date of a purchase paid from a wallet', () => {
    expect(assetInputSchema.safeParse({ ...laptop, purchasePrice: null }).success).toBe(false)
    expect(assetInputSchema.safeParse({ ...laptop, purchaseDate: null }).success).toBe(false)
  })

  it('rejects a negative value and unknown icons', () => {
    expect(assetInputSchema.safeParse({ ...laptop, value: -1 }).success).toBe(false)
    expect(assetInputSchema.safeParse({ ...laptop, icon: 'rocket' }).success).toBe(false)
  })
})

describe('assetReleaseSchema', () => {
  it('takes a sale into a wallet, a sale outside the app, or letting it go', () => {
    const date = '2026-12-01'
    const wallet = laptop.accountId
    expect(
      assetReleaseSchema.safeParse({ date, price: 5_000_000, accountId: wallet }).success,
    ).toBe(true)
    expect(assetReleaseSchema.safeParse({ date, price: 5_000_000, accountId: null }).success).toBe(
      true,
    )
    expect(assetReleaseSchema.safeParse({ date, price: null, accountId: null }).success).toBe(true)
    expect(assetReleaseSchema.safeParse({ date, price: null, accountId: wallet }).success).toBe(
      false,
    )
  })

  it('can be undone through an update', () => {
    expect(assetUpdateSchema.parse({ release: null })).toEqual({ release: null })
  })
})

describe('ownedAssetsValue', () => {
  it('counts only what is still owned', () => {
    const release = { date: '2026-11-01', price: 1_000_000, accountId: null }
    expect(
      ownedAssetsValue([
        { value: 9_000_000, release: null },
        { value: 2_000_000, release },
        { value: 500_000, release: null },
      ]),
    ).toBe(9_500_000)
  })
})

describe('assetChange', () => {
  it('compares the value now, or the sale price, with the purchase price', () => {
    expect(assetChange({ value: 9_000_000, purchasePrice: 15_000_000, release: null })).toEqual({
      amount: -6_000_000,
      ratio: -0.4,
    })
    const sold = { date: '2026-11-01', price: 16_500_000, accountId: null }
    expect(assetChange({ value: 9_000_000, purchasePrice: 15_000_000, release: sold })).toEqual({
      amount: 1_500_000,
      ratio: 0.1,
    })
  })

  it('has nothing to compare without both prices', () => {
    expect(assetChange({ value: 9_000_000, purchasePrice: null, release: null })).toBeNull()
    const lost = { date: '2026-11-01', price: null, accountId: null }
    expect(assetChange({ value: 9_000_000, purchasePrice: 1_000, release: lost })).toBeNull()
  })
})

describe('asset moves', () => {
  it('take money out of and back into a wallet, as neither income nor expense', () => {
    const moves = [
      { type: 'asset_buy', amount: 15_000_000, accountId: 'bca', toAccountId: null },
      { type: 'asset_sell', amount: 6_000_000, accountId: 'bca', toAccountId: null },
    ] as const
    expect(computeBalances([{ id: 'bca', initialBalance: 20_000_000 }], moves).get('bca')).toBe(
      11_000_000,
    )
    expect(summarize(moves)).toEqual({ income: 0, expense: 0, net: 0 })
  })
})
