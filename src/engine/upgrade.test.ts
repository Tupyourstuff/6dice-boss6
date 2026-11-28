import { describe, expect, it } from 'vitest'
import { DEFAULT_HOUSE_RULES } from '../models/defaults'
import type { BoxNumber, Player, Session, Wager, WagerFamily } from '../models/types'
import { migratePersistedState, type PersistedState } from '../persistence/storage'
import { aggregateSettlementAccounting, expectedStack, moneyOnTable, settlementItemImpact, totalBuyIn } from './accounting'
import { cleanOddsSuggestion, oddsQuickOptions } from './odds'
import { createRoll, evaluateRoll } from './settlement'
import { addBuyIn, addWager, advanceShooter, commitSettlement, createSession, showHandStreak, updateWager } from './state'
import { sortWagers } from './wagers'

const rules = () => structuredClone(DEFAULT_HOUSE_RULES)
const roster = (): Player[] => ['Teddy', 'Alex'].map((name, index) => ({ id: `p${index + 1}`, name, wagers: [] }))
const bet = (playerId: string, family: WagerFamily, amount: number, extra: Partial<Wager> = {}): Wager => ({
  id: `w-${crypto.randomUUID()}`, playerId, family, amount, working: true, createdAtRoll: 0, ...extra,
})
const table = (wagers: Wager[] = [], point: BoxNumber | null = null): Session => {
  const session = createSession(roster())
  return { ...session, point, players: session.players.map((player) => ({ ...player, wagers: wagers.filter((wager) => wager.playerId === player.id) })) }
}
const roll = (session: Session, total: number): { preview: ReturnType<typeof evaluateRoll>; session: Session } => {
  const house = rules()
  const preview = evaluateRoll(session, createRoll(total), house)
  return { preview, session: commitSettlement(session, preview, house) }
}

describe('repeat mode', () => {
  it.each([7, 11])('rebooks a $10 Pass after come-out %i with +$10 profit', (total) => {
    const result = roll(table([bet('p1', 'pass', 10)]), total)
    expect(result.preview.items[0]).toMatchObject({ outcome: 'win', netProfit: 10 })
    expect(result.session.players[0].wagers[0]).toMatchObject({ family: 'pass', amount: 10, repeat: true })
    expect(result.session.players[0].wagers[0].oddsAmount).toBeUndefined()
  })

  it.each([2, 3])('rebooks Don\'t Pass after come-out %i and honors repeat off', (total) => {
    const repeated = roll(table([bet('p1', 'dontPass', 10)]), total)
    expect(repeated.preview.items[0]).toMatchObject({ outcome: 'win', netProfit: 10 })
    expect(repeated.session.players[0].wagers[0]).toMatchObject({ family: 'dontPass', amount: 10 })
    expect(roll(table([bet('p1', 'dontPass', 10, { repeat: false })]), total).session.players[0].wagers).toHaveLength(0)
  })

  it('does not carry Don\'t Pass odds into its repeated flat', () => {
    const result = roll(table([bet('p1', 'dontPass', 10, { oddsAmount: 30 })], 6), 7)
    expect(result.preview.items[0]).toMatchObject({ outcome: 'win', netProfit: 35 })
    expect(result.session.players[0].wagers[0].oddsAmount).toBeUndefined()
  })

  it('rebooks a resolved line flat by default without carrying odds', () => {
    const original = bet('p1', 'pass', 10, { oddsAmount: 40 })
    const result = roll(table([original], 6), 6)
    expect(result.preview.items[0]).toMatchObject({ netProfit: 58, stakeReturned: 50 })
    expect(result.session.players[0].wagers).toHaveLength(1)
    expect(result.session.players[0].wagers[0]).toMatchObject({ family: 'pass', amount: 10, repeat: true })
    expect(result.session.players[0].wagers[0].id).not.toBe(original.id)
    expect(result.session.players[0].wagers[0].oddsAmount).toBeUndefined()
  })

  it('honors repeat off and rebooks a Bar 12 push without accounting a result', () => {
    const pass = bet('p1', 'pass', 10, { repeat: false })
    expect(roll(table([pass]), 7).session.players[0].wagers).toHaveLength(0)

    const dontCome = bet('p1', 'dontCome', 10)
    const pushed = roll(table([dontCome], 8), 12)
    expect(pushed.session.players[0].wagers[0]).toMatchObject({ family: 'dontCome', amount: 10, repeat: true })
    expect(pushed.session.handAccounting.p1.net).toBe(0)
  })

  it('pays only profit on each bar eleven and keeps exactly one fresh Come flat at the pressed amount', () => {
    const come = bet('p1', 'come', 10, { repeat: false })
    let session = addWager(table([], 8), come, rules())
    expect(() => updateWager(session, come.id, { repeat: true }, rules())).toThrow(/Repeat/)
    session = updateWager(session, come.id, { amount: 20 }, rules())
    for (let win = 1; win <= 2; win++) {
      const originalId = session.players[0].wagers[0].id
      const turn = roll(session, 11)
      expect(turn.preview.items[0]).toMatchObject({ wagerId: originalId, grossProfit: 20, chipsDelivered: 20, stakeReturned: 0 })
      session = turn.session
      expect(session.players[0].wagers).toHaveLength(1)
      const replacement = session.players[0].wagers[0]
      expect(replacement).toMatchObject({ family: 'come', amount: 20 })
      expect(replacement.id).not.toBe(originalId)
      expect(replacement.repeat).toBeUndefined()
      expect(replacement.oddsAmount).toBeUndefined()
      expect(session.sessionAccounting.p1.net).toBe(20 * win)
    }
  })

  it.each([2, 3, 7, 12])('clears Come on a bar %i without booking a future wager', (total) => {
    const turn = roll(table([bet('p1', 'come', 10, { repeat: true })], 8), total)
    expect(turn.preview.items[0].netProfit).toBe(total === 7 ? 10 : -10)
    expect(turn.session.players[0].wagers).toHaveLength(0)
    expect(turn.session.pendingRepeats).toHaveLength(0)
  })

  it.each([5, 7])('settles a traveled Come and its odds once on %i', (total) => {
    const come = bet('p1', 'come', 10, { repeat: true })
    let session = roll(table([come], 8), 5).session
    expect(session.players[0].wagers[0].destination).toBe(5)
    session = updateWager(session, come.id, { oddsAmount: 20 }, rules())
    session = roll(session, 11).session
    expect(session.players[0].wagers[0]).toMatchObject({ id: come.id, destination: 5, oddsAmount: 20 })
    expect(session.sessionAccounting.p1.net).toBe(0)
    session = roll(session, total).session
    expect(session.sessionAccounting.p1.net).toBe(total === 5 ? 40 : -30)
    expect(session.players[0].wagers).toHaveLength(0)
    expect(session.pendingRepeats).toHaveLength(0)
    if (total === 7) {
      session = roll(advanceShooter(showHandStreak(session)), 6).session
      expect(session.players[0].wagers).toHaveLength(0)
    }
  })

  it.each([2, 3])('rebooks Don\'t Come after %i without carrying prior odds', (total) => {
    const result = roll(table([bet('p1', 'dontCome', 10)], 8), total)
    expect(result.preview.items[0]).toMatchObject({ outcome: 'win', netProfit: 10 })
    expect(result.session.players[0].wagers[0]).toMatchObject({ family: 'dontCome', amount: 10 })
    expect(result.session.players[0].wagers[0].oddsAmount).toBeUndefined()
  })
})

describe('odds controls and Come-out protection', () => {
  it.each(['pass', 'dontPass', 'come', 'dontCome'] as const)('generates 1X through 5X for %s and respects the house maximum', (family) => {
    const wager = bet('p1', family, 10, family === 'come' || family === 'dontCome' ? { destination: 6 } : {})
    expect(oddsQuickOptions(wager, 6, rules()).map((option) => option.amount)).toEqual([10, 20, 30, 40, 50])
    const shortHouse = { ...rules(), maxPassOdds: 3, maxDontOdds: 3 }
    expect(oddsQuickOptions(wager, 6, shortHouse).map((option) => option.allowed)).toEqual([true, true, true, false, false])
  })

  it.each([4, 5, 6, 8, 9, 10] as const)('centralizes a practical clean suggestion behind %i', (point) => {
    const expectedPass = ({ 4: null, 5: 22, 6: 25, 8: 25, 9: 22, 10: null } as const)[point]
    const expectedDont = ({ 4: 22, 5: 24, 6: 24, 8: 24, 9: 24, 10: 22 } as const)[point]
    for (const family of ['pass', 'come'] as const) {
      const wager = bet('p1', family, 10, { oddsAmount: 23, ...(family === 'come' ? { destination: point } : {}) })
      expect(cleanOddsSuggestion(wager, point, rules())).toBe(expectedPass)
    }
    for (const family of ['dontPass', 'dontCome'] as const) {
      const wager = bet('p1', family, 10, { oddsAmount: 23, ...(family === 'dontCome' ? { destination: point } : {}) })
      expect(cleanOddsSuggestion(wager, point, rules())).toBe(expectedDont)
    }
  })

  it('defaults traveled Come odds off on Come-out and protects the odds stake', () => {
    const come = bet('p1', 'come', 10, { destination: 9, oddsAmount: 20 })
    let session = roll(table([come], 6), 6).session
    expect(session.point).toBeNull()
    expect(session.players[0].wagers[0].oddsWorking).toBe(false)
    const resolved = roll(session, 9)
    expect(resolved.preview.items[0]).toMatchObject({ netProfit: 10, stakeReturned: 30, chipsDelivered: 40 })
    expect(resolved.preview.accounting.p1).toMatchObject({ paid: 10, lost: 0, net: 10 })
  })

  it('allows Come odds to be called working during Come-out', () => {
    const come = bet('p1', 'come', 10, { destination: 9, oddsAmount: 20 })
    let session = roll(table([come], 6), 6).session
    session = updateWager(session, come.id, { oddsWorking: true }, rules())
    expect(roll(session, 9).preview.items[0]).toMatchObject({ netProfit: 40, stakeReturned: 30 })
  })

  it('protects Don\'t Come odds symmetrically and restores standard working state on a new point', () => {
    const dont = bet('p1', 'dontCome', 10, { destination: 9, oddsAmount: 30 })
    let session = roll(table([dont], 6), 6).session
    expect(session.players[0].wagers[0].oddsWorking).toBe(false)
    expect(roll(session, 9).preview.items[0]).toMatchObject({ netProfit: -10, stakeReturned: 30 })

    session = roll(table([dont], 6), 6).session
    session = roll(session, 8).session
    expect(session.players[0].wagers[0].oddsWorking).toBe(true)
  })
})

describe('money, ordering, and accounting', () => {
  it('counts every active flat and odds stake, including OFF wagers, but no buy-in capital', () => {
    const player: Player = {
      id: 'p1', name: 'Teddy', wagers: [
        bet('p1', 'pass', 10, { oddsAmount: 40 }),
        bet('p1', 'come', 10, { destination: 9, oddsAmount: 20, oddsWorking: false }),
        bet('p1', 'place', 24, { target: 6, working: false }),
        bet('p1', 'hardway', 2, { target: 8 }),
        bet('p1', 'field', 10),
      ],
    }
    expect(moneyOnTable(player)).toBe(116)
  })

  it('sorts active wagers by family and number without timestamp ordering', () => {
    const wagers = [
      bet('p1', 'field', 10), bet('p1', 'place', 10, { target: 10 }), bet('p1', 'hardway', 2, { target: 4 }),
      bet('p1', 'dontCome', 10, { destination: 8 }), bet('p1', 'buy', 20, { target: 5 }), bet('p1', 'pass', 10),
      bet('p1', 'lay', 30, { target: 6 }), bet('p1', 'come', 10, { destination: 5 }), bet('p1', 'place', 10, { target: 4 }),
      bet('p1', 'dontPass', 10), bet('p1', 'anySeven', 5),
    ]
    expect(sortWagers(wagers).map((wager) => `${wager.family}${wager.destination ?? wager.target ?? ''}`)).toEqual([
      'pass', 'dontPass', 'come5', 'dontCome8', 'place4', 'place10', 'buy5', 'lay6', 'hardway4', 'field', 'anySeven',
    ])
  })

  it('keeps returned stake out of profit and separates paid, lost, commission, and net', () => {
    const impact = settlementItemImpact({ wagerId: 'w1', playerId: 'p1', label: 'BUY 4', outcome: 'win', wagerAmount: 20, oddsAmount: 0, grossProfit: 40, commission: 2, netProfit: 38, stakeReturned: 0, chipsDelivered: 38, remains: true, note: '' })
    expect(impact).toEqual({ paid: 40, lost: 0, commission: 2, net: 38, settlements: 1 })
    expect(aggregateSettlementAccounting([], ['p1']).p1.net).toBe(0)
    const passWin = roll(table([bet('p1', 'pass', 10)]), 7).preview
    expect(passWin.items[0].stakeReturned).toBe(10)
    expect(passWin.accounting.p1).toMatchObject({ paid: 10, lost: 0, net: 10 })
  })

  it('freezes whole-hand P/L at seven-out, resets hand totals, and retains session totals', () => {
    let session = table([bet('p1', 'pass', 10), bet('p2', 'dontPass', 10)])
    session = roll(session, 7).session
    session = roll(session, 6).session
    session = addWager(session, bet('p1', 'place', 12, { target: 6 }), rules())
    session = addWager(session, bet('p2', 'field', 10), rules())
    session = roll(session, 6).session
    session = roll(session, 8).session
    session = addWager(session, bet('p1', 'anySeven', 5), rules())
    session = roll(session, 7).session

    expect(session.phase).toBe('handAccounting')
    expect(session.lastHandSummary?.p1).toMatchObject({ paid: 54, lost: 22, net: 32 })
    expect(session.lastHandSummary?.p2).toMatchObject({ paid: 10, lost: 30, net: -20 })
    const sessionTotals = structuredClone(session.sessionAccounting)
    session = advanceShooter(showHandStreak(session))
    expect(session.handAccounting.p1.net).toBe(0)
    expect(session.handAccounting.p2.net).toBe(0)
    expect(session.sessionAccounting).toEqual(sessionTotals)
  })

  it('tracks original buy-in and rebuys as capital without changing gaming P/L', () => {
    let session = createSession(roster())
    session = addBuyIn(session, 'p1', 200)
    session = addBuyIn(session, 'p1', 300)
    expect(session.buyIns.p1.map((entry) => entry.kind)).toEqual(['original', 'rebuy'])
    expect(totalBuyIn(session.buyIns.p1)).toBe(500)
    expect(session.sessionAccounting.p1.net).toBe(0)
    expect(expectedStack(session.buyIns.p1, 120)).toBe(620)
    expect(expectedStack(session.buyIns.p1, -410)).toBe(90)
  })
})

describe('persistence migration', () => {
  it('supplies safe defaults without fabricating historical accounting', () => {
    const session = table([bet('p1', 'come', 10, { destination: 9, oddsAmount: 20 })])
    const legacy = structuredClone(session) as unknown as Record<string, unknown>
    for (const key of ['pendingRepeats', 'sessionAccounting', 'handAccounting', 'lastHandSummary', 'buyIns']) delete legacy[key]
    const wagers = (legacy.players as Player[])[0].wagers
    delete wagers[0].repeat
    delete wagers[0].oddsWorking
    const state = migratePersistedState({ version: 1, roster: roster(), houseRules: rules(), session: legacy as unknown as Session } satisfies PersistedState)
    expect(state.version).toBe(2)
    expect(state.session?.players[0].wagers[0].repeat).toBeUndefined()
    expect(state.session?.players[0].wagers[0].oddsWorking).toBe(false)
    expect(state.session?.sessionAccounting.p1.net).toBe(0)
    expect(state.session?.handAccounting.p1.net).toBe(0)
    expect(state.session?.buyIns.p1).toEqual([])
  })

  it('discards old Come repeat preferences and queued Come bets while retaining live bets, funds and Don’t Come repeats', () => {
    const come = bet('p1', 'come', 10, { destination: 9, oddsAmount: 20, oddsWorking: true, repeat: true })
    const calledWorking = bet('p2', 'dontCome', 10, { destination: 5, oddsWorkingOverride: 'working', oddsAmount: 30, repeat: false })
    const session = addBuyIn(table([come, calledWorking]), 'p1', 200)
    const legacy = {
      ...session,
      pendingRepeats: [
        { id: 'obsolete', playerId: 'p1', family: 'come', amount: 10, createdAtRoll: 0 },
        { id: 'keep', playerId: 'p2', family: 'dontCome', amount: 10, createdAtRoll: 0 },
      ],
    }
    const stored = { version: 2, roster: roster(), houseRules: rules(), session: legacy }
    const migrated = migratePersistedState(JSON.parse(JSON.stringify(stored))).session!
    expect(migrated.players[0].wagers[0]).toMatchObject({ id: come.id, oddsAmount: 20, oddsWorking: false })
    expect(migrated.players[0].wagers[0].repeat).toBeUndefined()
    expect(migrated.players[1].wagers[0]).toMatchObject({ id: calledWorking.id, oddsWorking: true, repeat: false })
    expect(migrated.buyIns).toEqual(session.buyIns)
    expect(migrated.sessionAccounting).toEqual(session.sessionAccounting)
    const next = roll(migrated, 6).session
    expect(next.players[0].wagers.map((wager) => wager.id)).toEqual([come.id])
    expect(next.players[1].wagers.map((wager) => wager.id)).toEqual([calledWorking.id, 'keep'])
  })
})
