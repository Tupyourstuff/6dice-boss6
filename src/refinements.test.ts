import { describe, expect, it } from 'vitest'
import { hornFamilyForAmount, hornHighForAmount, hornNeedsHigh } from './engine/horn'
import { quickPay } from './engine/quickPay'
import { createSession } from './engine/state'
import { validateWager } from './engine/validation'
import { DEFAULT_HOUSE_RULES } from './models/defaults'
import type { PersistedState } from './persistence/storage'
import { migratePersistedState } from './persistence/storage'
import { compactPlayerName } from './utils/names'

describe('focused gameplay refinements', () => {
  it('derives Horn High only when the displayed Horn amount is uneven', () => {
    expect(hornNeedsHigh(5)).toBe(true)
    expect(hornFamilyForAmount(5)).toBe('hornHigh')
    expect(hornHighForAmount(5, 11)).toBe(11)
    expect(hornNeedsHigh(8)).toBe(false)
    expect(hornFamilyForAmount(8)).toBe('horn')
    expect(hornHighForAmount(8, 11)).toBeUndefined()
  })

  it('requires a high number for any uneven Horn amount and preserves payout math', () => {
    const rules = structuredClone(DEFAULT_HOUSE_RULES)
    const draft = { id: 'horn-6', playerId: 'p1', family: 'hornHigh' as const, amount: 6, hornHigh: 2 as const, working: true, createdAtRoll: 0 }
    expect(validateWager(draft, rules, null).valid).toBe(true)
    expect(validateWager({ ...draft, hornHigh: undefined }, rules, null).valid).toBe(false)
    expect(quickPay('hornHigh', 6, rules, 2, 2).valid).toBe(true)
  })

  it('uses first names for compact labels without modifying stored names', () => {
    const fullName = '  Avery Morgan-Smith  '
    expect(compactPlayerName(fullName)).toBe('Avery')
    expect(fullName).toBe('  Avery Morgan-Smith  ')
  })

  it('keeps the seat number visible when switching between default players', () => {
    const seats = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5']
    expect(seats.map(compactPlayerName)).toEqual(seats)
  })

  it('normalizes the legacy persisted come-out-seven semantic', () => {
    const players = [{ id: 'p1', name: 'Avery Morgan', wagers: [] }]
    const session = createSession(players)
    const state: PersistedState = {
      version: 1,
      roster: players,
      houseRules: structuredClone(DEFAULT_HOUSE_RULES),
      session: {
        ...session,
        rollHistory: [{ id: 'r1', total: 7, isHard: false, createdAt: '2026-01-01T00:00:00Z', semantic: 'comeOutNatural' }],
      },
    }
    ;(state.session!.rollHistory[0] as unknown as { semantic: string }).semantic = 'comeOutSeven'
    expect(migratePersistedState(state).session?.rollHistory[0].semantic).toBe('comeOutNatural')
  })
})
