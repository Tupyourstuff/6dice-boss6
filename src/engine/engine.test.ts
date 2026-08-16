import { describe, expect, it } from 'vitest'
import { DEFAULT_HOUSE_RULES } from '../models/defaults'
import type { BoxNumber, HouseRules, Player, Session, Wager, WagerFamily } from '../models/types'
import { buyCommission, buyProfit, dontOddsProfit, fieldMultiplier, hardwayProfit, layCommission, layProfit, passOddsProfit, placeProfit, straightProfit } from './payouts'
import { quickPay } from './quickPay'
import { createRoll, evaluateRoll } from './settlement'
import { addWager, commitSettlement, createSession, takeDownWager, updateWager } from './state'
import { validateWager } from './validation'

const rules = (): HouseRules => structuredClone(DEFAULT_HOUSE_RULES)
const roster = (names = ['A', 'B', 'C']): Player[] => names.map((name, index) => ({ id: `p${index + 1}`, name, wagers: [] }))
const wager = (playerId: string, family: WagerFamily, amount: number, extra: Partial<Wager> = {}): Wager => ({
  id: `w-${playerId}-${family}-${crypto.randomUUID()}`,
  playerId,
  family,
  amount,
  working: true,
  createdAtRoll: 0,
  ...extra,
})
const table = (wagers: Wager[] = [], point: BoxNumber | null = null): Session => {
  const session = createSession(roster())
  return {
    ...session,
    point,
    players: session.players.map((player) => ({ ...player, wagers: wagers.filter((candidate) => candidate.playerId === player.id) })),
  }
}
const settle = (session: Session, total: number, dice?: readonly [number, number]) => {
  const house = rules()
  const preview = evaluateRoll(session, createRoll(total, dice), house)
  return { preview, next: commitSettlement(session, preview, house) }
}
const resultFor = (session: Session, wagerId: string, total: number, dice?: readonly [number, number]) =>
  evaluateRoll(session, createRoll(total, dice), rules()).items.find((item) => item.wagerId === wagerId)!

describe('Place payouts', () => {
  it.each([
    [10, 4, 18], [10, 10, 18], [10, 5, 14], [10, 9, 14],
    [12, 6, 14], [24, 6, 28], [12, 8, 14], [36, 8, 42],
  ])('$%i Place %i pays $%i', (amount, target, profit) => {
    expect(placeProfit(amount, target as BoxNumber)).toBe(profit)
  })

  it('loses a working Place wager on 7', () => {
    const bet = wager('p1', 'place', 24, { target: 6 })
    const item = resultFor(table([bet], 8), bet.id, 7)
    expect(item).toMatchObject({ outcome: 'lose', netProfit: -24, remains: false })
  })
})

describe('Pass Line state machine', () => {
  it.each([[7, 'win'], [11, 'win'], [2, 'lose'], [3, 'lose'], [12, 'lose']] as const)('resolves come-out %i as %s', (total, outcome) => {
    const bet = wager('p1', 'pass', 10)
    expect(resultFor(table([bet]), bet.id, total).outcome).toBe(outcome)
  })

  it.each([4,5,6,8,9,10])('establishes point %i without mutating preview state', (total) => {
    const session = table([wager('p1', 'pass', 10)])
    const preview = evaluateRoll(session, createRoll(total), rules())
    expect(preview.nextPoint).toBe(total)
    expect(session.point).toBeNull()
    expect(session.rollHistory).toHaveLength(0)
  })

  it('point repeat pays Pass and turns point off', () => {
    const bet = wager('p1', 'pass', 10)
    const { preview, next } = settle(table([bet], 8), 8)
    expect(preview.items[0]).toMatchObject({ outcome: 'win', netProfit: 10, stakeReturned: 10 })
    expect(next.point).toBeNull()
    expect(next.players[0].wagers).toHaveLength(1)
    expect(next.players[0].wagers[0]).toMatchObject({ family: 'pass', amount: 10, repeat: true })
  })

  it('point-on 7 loses Pass and ends the hand', () => {
    const bet = wager('p1', 'pass', 10)
    const { preview, next } = settle(table([bet], 8), 7)
    expect(preview.handEnded).toBe(true)
    expect(next.phase).toBe('handAccounting')
    expect(preview.items[0].outcome).toBe('lose')
  })
})

describe("Don't Pass · Bar 12", () => {
  it.each([[2,'win'],[3,'win'],[7,'lose'],[11,'lose'],[12,'push']] as const)('resolves come-out %i as %s', (total, outcome) => {
    const bet = wager('p1', 'dontPass', 10)
    expect(resultFor(table([bet]), bet.id, total).outcome).toBe(outcome)
  })
  it('loses when the point is made', () => {
    const bet = wager('p1', 'dontPass', 10)
    expect(resultFor(table([bet], 6), bet.id, 6).outcome).toBe('lose')
  })
  it('wins on seven-out', () => {
    const bet = wager('p1', 'dontPass', 10)
    expect(resultFor(table([bet], 6), bet.id, 7)).toMatchObject({ outcome: 'win', netProfit: 10 })
  })
  it('supports an edited Bar 2 house rule', () => {
    const house = { ...rules(), dontBar: 2 as const }
    const bet = wager('p1', 'dontPass', 10)
    expect(evaluateRoll(table([bet]), createRoll(2), house).items[0].outcome).toBe('push')
    expect(evaluateRoll(table([bet]), createRoll(12), house).items[0].outcome).toBe('win')
  })
})

describe('Odds and denomination validation', () => {
  it.each([[10,4,20],[10,10,20],[10,5,15],[10,9,15],[10,6,12],[10,8,12]])('Pass/Come $%i behind %i pays $%i', (amount, point, profit) => {
    expect(passOddsProfit(amount, point as BoxNumber)).toBe(profit)
  })
  it.each([[20,4,10],[20,10,10],[30,5,20],[30,9,20],[30,6,25],[30,8,25]])("Don't odds $%i against %i pays $%i", (amount, point, profit) => {
    expect(dontOddsProfit(amount, point as BoxNumber)).toBe(profit)
  })
  it('enforces the 5X maximum', () => {
    const bet = wager('p1', 'pass', 10, { oddsAmount: 51 })
    expect(validateWager(bet, rules(), 6)).toMatchObject({ valid: false })
  })
  it('warns for fractional chip payouts without calling them illegal', () => {
    const bet = wager('p1', 'place', 13, { target: 6 })
    const validation = validateWager(bet, rules(), 8)
    expect(validation.valid).toBe(true)
    expect(validation.warnings[0]).toContain('fractional')
  })
})

describe('Field', () => {
  it.each([[2,2],[3,1],[4,1],[5,null],[6,null],[7,null],[8,null],[9,1],[10,1],[11,1],[12,2]])('total %i has multiplier %s', (total, multiplier) => {
    expect(fieldMultiplier(total, rules())).toBe(multiplier)
  })
})

describe('Hardways', () => {
  it.each([[4,7],[6,9],[8,9],[10,7]])('Hard %i pays %i:1', (target, multiple) => {
    expect(hardwayProfit(2, target)).toBe(2 * multiple)
  })
  it.each([[4,[1,3]],[6,[2,4]],[8,[3,5]],[10,[4,6]]] as const)('easy %i kills the Hardway', (target, dice) => {
    const bet = wager('p1', 'hardway', 2, { target })
    expect(resultFor(table([bet], 8), bet.id, target, dice).outcome).toBe('lose')
  })
  it.each([[4,[2,2]],[6,[3,3]],[8,[4,4]],[10,[5,5]]] as const)('hard %i wins and remains', (target, dice) => {
    const bet = wager('p1', 'hardway', 2, { target })
    expect(resultFor(table([bet], 8), bet.id, target, dice)).toMatchObject({ outcome: 'win', remains: true })
  })
  it('7 kills every working Hardway', () => {
    const bets = [4,6,8,10].map((target) => wager('p1', 'hardway', 2, { target: target as 4|6|8|10 }))
    expect(evaluateRoll(table(bets, 8), createRoll(7), rules()).items.every((item) => item.outcome === 'lose')).toBe(true)
  })
})

describe('Propositions and combinations', () => {
  it.each([[2,30],[3,15],[11,15],[12,30]])('Straight %i pays %i:1', (target, multiple) => {
    expect(straightProfit(2, target as 2|3|11|12)).toBe(2 * multiple)
  })
  it('Any Seven wins only on 7', () => {
    const bet = wager('p1', 'anySeven', 5)
    expect(resultFor(table([bet], 8), bet.id, 7).netProfit).toBe(20)
    expect(resultFor(table([bet], 8), bet.id, 6).netProfit).toBe(-5)
  })
  it.each([2,3,12])('Any Craps pays 7:1 on %i', (total) => {
    const bet = wager('p1', 'anyCraps', 2)
    expect(resultFor(table([bet], 8), bet.id, total).netProfit).toBe(14)
  })
  it.each([[2,6],[3,6],[12,6],[11,14],[7,-2]])('C&E $2 nets %i on %i', (total, net) => {
    const bet = wager('p1', 'ce', 2)
    expect(resultFor(table([bet], 8), bet.id, total).netProfit).toBe(net)
  })
  it.each([[2,54],[3,24],[11,24],[12,54]])('equal Horn nets the correct amount on %i', (total, net) => {
    expect(quickPay('horn', 8, rules(), total).netProfit).toBe(net)
  })
  it.each([[2,57],[3,27],[11,27],[12,57]])('$5 Horn High on its winning high %i nets $%i', (high, net) => {
    expect(quickPay('hornHigh', 5, rules(), high, high as 2|3|11|12).netProfit).toBe(net)
  })
  it('a losing Horn loses the entire wager', () => {
    const bet = wager('p1', 'hornHigh', 5, { hornHigh: 2 })
    expect(resultFor(table([bet], 8), bet.id, 7).netProfit).toBe(-5)
  })
})

describe('Buy and Lay', () => {
  it.each([[4,40],[5,30],[6,24],[8,24],[9,30],[10,40]])('$20 Buy %i has $%i true-odds gross', (target, gross) => {
    expect(buyProfit(20, target as BoxNumber)).toBe(gross)
  })
  it.each([[4,20],[5,80/3],[6,100/3],[8,100/3],[9,80/3],[10,20]])('$40 Lay %i has reverse true-odds gross', (target, gross) => {
    expect(layProfit(40, target as BoxNumber)).toBeCloseTo(gross)
  })
  it('Buy commission is based on the wager and charged only on win', () => {
    const house = rules()
    expect(buyCommission(20, house)).toBe(1)
    const bet = wager('p1', 'buy', 20, { target: 4 })
    expect(resultFor(table([bet], 8), bet.id, 4)).toMatchObject({ grossProfit: 40, commission: 1, netProfit: 39 })
    expect(resultFor(table([bet], 8), bet.id, 7).commission).toBe(0)
  })
  it('Lay commission uses potential win and is charged only on win', () => {
    const house = rules()
    expect(layCommission(20, house)).toBe(1)
    const bet = wager('p1', 'lay', 40, { target: 4 })
    expect(resultFor(table([bet], 8), bet.id, 7)).toMatchObject({ grossProfit: 20, commission: 1, netProfit: 19 })
    expect(resultFor(table([bet], 8), bet.id, 4).commission).toBe(0)
  })
})

describe('Come and Don\'t Come', () => {
  it.each([[7,'win'],[11,'win'],[2,'lose'],[3,'lose'],[12,'lose']] as const)('Come initial %i is %s', (total, outcome) => {
    const bet = wager('p1', 'come', 10)
    expect(resultFor(table([bet], 8), bet.id, total).outcome).toBe(outcome)
  })
  it.each([4,5,6,8,9,10])('Come travels independently to %i', (total) => {
    const bet = wager('p1', 'come', 10)
    const { preview, next } = settle(table([bet], 8), total)
    expect(preview.nextPoint).toBe(total === 8 ? null : 8)
    expect(next.players[0].wagers[0].destination).toBe(total)
  })
  it('Come number with odds wins on its number and loses on 7', () => {
    const bet = wager('p1', 'come', 10, { destination: 5, oddsAmount: 20 })
    expect(resultFor(table([bet], 8), bet.id, 5)).toMatchObject({ outcome: 'win', netProfit: 40, stakeReturned: 30 })
    expect(resultFor(table([bet], 8), bet.id, 7)).toMatchObject({ outcome: 'lose', netProfit: -30 })
  })
  it.each([[2,'win'],[3,'win'],[7,'lose'],[11,'lose'],[12,'push']] as const)("Don't Come initial %i is %s", (total, outcome) => {
    const bet = wager('p1', 'dontCome', 10)
    expect(resultFor(table([bet], 8), bet.id, total).outcome).toBe(outcome)
  })
  it('Don\'t Come travels, loses on its number and wins with odds on 7', () => {
    const initial = wager('p1', 'dontCome', 10)
    const travelled = settle(table([initial], 8), 5).next.players[0].wagers[0]
    const withOdds = { ...travelled, oddsAmount: 30 }
    expect(resultFor(table([withOdds], 8), withOdds.id, 5).outcome).toBe('lose')
    expect(resultFor(table([withOdds], 8), withOdds.id, 7)).toMatchObject({ outcome: 'win', netProfit: 30, stakeReturned: 40 })
  })
})

describe('Working, take down and settlement safety', () => {
  it('OFF wagers ignore winning and losing rolls', () => {
    const bet = wager('p1', 'place', 12, { target: 6, working: false })
    expect(resultFor(table([bet], 8), bet.id, 6).outcome).toBe('noChange')
    expect(resultFor(table([bet], 8), bet.id, 7).outcome).toBe('noChange')
  })
  it('applies point-on defaults while preserving an explicit OFF call', () => {
    const defaultOff = wager('p1', 'place', 12, { target: 6, working: false })
    const turnedOn = settle(table([defaultOff]), 8).next
    expect(turnedOn.players[0].wagers[0].working).toBe(true)
    const calledOff = wager('p1', 'place', 12, { target: 6, working: false, workingOverride: 'off' })
    const staysOff = settle(table([calledOff]), 8).next
    expect(staysOff.players[0].wagers[0].working).toBe(false)
  })
  it('take down returns stake and removes the wager without win/loss', () => {
    const bet = wager('p1', 'place', 12, { target: 6 })
    const result = takeDownWager(table([bet], 8), bet.id)
    expect(result.stakeReturned).toBe(12)
    expect(result.session.players[0].wagers).toHaveLength(0)
  })
  it('preview and cancellation leave state unchanged', () => {
    const session = table([wager('p1', 'pass', 10)])
    const before = structuredClone(session)
    evaluateRoll(session, createRoll(6), rules())
    expect(session).toEqual(before)
  })
  it('commit applies once and rejects double submission', () => {
    const session = table([wager('p1', 'pass', 10)])
    const house = rules()
    const preview = evaluateRoll(session, createRoll(7), house)
    const committed = commitSettlement(session, preview, house)
    expect(committed.rollHistory).toHaveLength(1)
    expect(() => commitSettlement(committed, preview, house)).toThrow()
  })
  it('rejects negative, zero, NaN, unsupported targets and premature odds', () => {
    expect(validateWager(wager('p1','field',-1), rules(), 8).valid).toBe(false)
    expect(validateWager(wager('p1','field',0), rules(), 8).valid).toBe(false)
    expect(validateWager(wager('p1','field',Number.NaN), rules(), 8).valid).toBe(false)
    expect(validateWager(wager('p1','hardway',2,{ target: 5 as 4 }), rules(), 8).valid).toBe(false)
    expect(validateWager(wager('p1','come',10,{ oddsAmount: 10 }), rules(), 8).valid).toBe(false)
  })
  it('prevents Come wagers before a main point', () => {
    const session = createSession(roster())
    expect(() => addWager(session, wager('p1','come',10), rules())).toThrow()
  })
  it('press and odds edits validate centrally', () => {
    const house = rules()
    const bet = wager('p1','place',12,{ target: 6 })
    const pressed = updateWager(table([bet],8), bet.id, { amount: 18 }, house)
    expect(pressed.players[0].wagers[0].amount).toBe(18)
  })
  it('Quick Pay flags inconvenient Place denominations without inventing a payout rule', () => {
    const calculation = quickPay('place', 28, rules(), 6)
    expect(calculation.valid).toBe(true)
    expect(calculation.warning).toContain('multiple of $6')
  })
})

describe('Shooter counter semantics', () => {
  it('counts come-out naturals and craps without ending the hand', () => {
    let session = table()
    session = settle(session, 7).next
    expect(session.shooter.rollCount).toBe(1); expect(session.phase).toBe('betsOpen'); expect(session.rollHistory.at(-1)?.semantic).toBe('comeOutNatural')
    session = settle(session, 2).next
    expect(session.shooter.rollCount).toBe(2); expect(session.phase).toBe('betsOpen'); expect(session.rollHistory.at(-1)?.semantic).toBe('comeOutCraps')
    session = settle(session, 11).next
    expect(session.rollHistory.at(-1)?.semantic).toBe('comeOutNatural')
    session = settle(session, 12).next
    expect(session.rollHistory.at(-1)?.semantic).toBe('comeOutCraps')
    session = settle(session, 6).next
    session = settle(session, 3).next
    expect(session.rollHistory.map((roll) => roll.semantic)).toEqual([
      'comeOutNatural', 'comeOutCraps', 'comeOutNatural', 'comeOutCraps', 'standard', 'standard',
    ])
  })
  it('point made continues; seven-out increments and ends', () => {
    let session = table([], 6)
    session = settle(session, 6).next
    expect(session.shooter.rollCount).toBe(1); expect(session.phase).toBe('betsOpen')
    session = { ...session, point: 8 }
    session = settle(session, 7).next
    expect(session.shooter.rollCount).toBe(2); expect(session.phase).toBe('handAccounting')
    expect(session.rollHistory.at(-1)?.semantic).toBe('sevenOut')
  })
})
