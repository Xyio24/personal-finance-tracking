import { describe, expect, it } from 'vitest'
import { balanceAdjustment, balanceAdjustmentSchema } from './accounts'
import { computeBalances, summarize } from './balances'

describe('balanceAdjustment', () => {
  it('records money spent without a note as an expense ("Lupa dicatat")', () => {
    expect(balanceAdjustment(1_250_000, 1_000_000, 'unrecorded')).toEqual({
      type: 'expense',
      amount: 250_000,
    })
  })

  it('records money that arrived unnoticed as income', () => {
    expect(balanceAdjustment(-50_000, 100_000, 'unrecorded')).toEqual({
      type: 'income',
      amount: 150_000,
    })
  })

  it('corrects without income or expense ("Koreksi saja")', () => {
    expect(balanceAdjustment(500_000, 520_000, 'correction')).toEqual({
      type: 'adjustment_in',
      amount: 20_000,
    })
    expect(balanceAdjustment(500_000, 0, 'correction')).toEqual({
      type: 'adjustment_out',
      amount: 500_000,
    })
  })

  it('has nothing to do when the balances match', () => {
    expect(balanceAdjustment(75_000, 75_000, 'unrecorded')).toBeNull()
  })

  it('brings the wallet exactly to the real balance, in both modes', () => {
    for (const mode of ['unrecorded', 'correction'] as const) {
      for (const [current, real] of [
        [1_000, 400],
        [400, 1_000],
        [-300, 0],
      ] as const) {
        const move = balanceAdjustment(current, real, mode)
        if (!move) throw new Error('expected a move')
        const balances = computeBalances(
          [{ id: 'w', initialBalance: current }],
          [{ ...move, accountId: 'w', toAccountId: null }],
        )
        expect(balances.get('w')).toBe(real)
      }
    }
  })

  it('leaves reports alone for a correction', () => {
    const move = balanceAdjustment(100, 50, 'correction')
    expect(move && summarize([move])).toEqual({ income: 0, expense: 0, net: 0 })
  })
})

describe('balanceAdjustmentSchema', () => {
  it('accepts a negative real balance (a credit card) and trims the note', () => {
    const parsed = balanceAdjustmentSchema.parse({
      balance: -200_000,
      mode: 'correction',
      date: '2026-12-01',
      note: '  tagihan  ',
    })
    expect(parsed).toMatchObject({ balance: -200_000, note: 'tagihan' })
  })

  it('rejects unknown modes and fractional amounts', () => {
    const base = { balance: 1000, mode: 'unrecorded', date: '2026-12-01' }
    expect(balanceAdjustmentSchema.safeParse({ ...base, mode: 'guess' }).success).toBe(false)
    expect(balanceAdjustmentSchema.safeParse({ ...base, balance: 10.5 }).success).toBe(false)
    expect(balanceAdjustmentSchema.safeParse(base).success).toBe(true)
  })
})
