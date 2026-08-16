import { describe, expect, it } from 'vitest'
import { DEFAULT_HOUSE_RULES } from '../models/defaults'
import type { Player, Session, Wager, WagerFamily } from '../models/types'
import { addWager, commitSettlement, createSession, updateWager } from './state'
import { createRoll, evaluateRoll } from './settlement'

const rules = structuredClone(DEFAULT_HOUSE_RULES)
const players: Player[] = ['Avery','Blake','Casey'].map((name, index) => ({ id: `p${index + 1}`, name, wagers: [] }))
const bet = (playerId: string, family: WagerFamily, amount: number, extra: Partial<Wager> = {}): Wager => ({ id: `w-${crypto.randomUUID()}`, playerId, family, amount, working: true, createdAtRoll: 0, ...extra })
const add = (session: Session, wager: Wager) => addWager(session, wager, rules)
const roll = (session: Session, total: number, dice?: readonly [number,number]) => {
  const preview = evaluateRoll(session, createRoll(total, dice), rules)
  return { preview, session: commitSettlement(session, preview, rules) }
}
const allWagers = (session: Session) => session.players.flatMap((player) => player.wagers)

describe('substantial three-player dealer simulation', () => {
  it('tracks every wager, point, destination, odds, roll and ribbon semantic through a full hand', () => {
    let session = createSession(players)
    const passA = bet('p1','pass',10,{ repeat: false })
    const dontB = bet('p2','dontPass',10,{ repeat: false })
    session = add(add(session, passA), dontB)

    // 1 · Come-out establishes 8. Preview remains atomic.
    const first = evaluateRoll(session, createRoll(8, [4,4]), rules)
    expect(session.point).toBeNull()
    expect(first.nextPoint).toBe(8)
    session = commitSettlement(session, first, rules)
    expect(session.point).toBe(8)
    expect(session.shooter.rollCount).toBe(1)
    expect(allWagers(session)).toHaveLength(2)
    session = updateWager(session, passA.id, { oddsAmount: 50 }, rules)
    session = updateWager(session, dontB.id, { oddsAmount: 48 }, rules)
    expect(allWagers(session).find((wager) => wager.id === passA.id)?.oddsAmount).toBe(50)
    expect(allWagers(session).find((wager) => wager.id === dontB.id)?.oddsAmount).toBe(48)

    // Add persistent and one-roll wagers plus a Come bet.
    const placeA = bet('p1','place',24,{ target: 6 })
    const fieldA = bet('p1','field',10)
    const hardB = bet('p2','hardway',2,{ target: 6 })
    const comeC = bet('p3','come',10)
    const hornC = bet('p3','hornHigh',5,{ hornHigh: 11 })
    for (const wager of [placeA, fieldA, hardB, comeC, hornC]) session = add(session, wager)

    // 2 · Five moves Come, loses Field and Horn, leaves unrelated wagers.
    let turn = roll(session, 5)
    expect(turn.preview.items.find((item) => item.wagerId === comeC.id)).toMatchObject({ outcome: 'move', destination: 5 })
    expect(turn.preview.items.find((item) => item.wagerId === fieldA.id)?.outcome).toBe('lose')
    expect(turn.preview.items.find((item) => item.wagerId === placeA.id)?.outcome).toBe('noChange')
    session = turn.session
    expect(session.point).toBe(8)
    expect(session.shooter.rollCount).toBe(2)
    expect(allWagers(session).find((wager) => wager.id === comeC.id)?.destination).toBe(5)
    expect(allWagers(session).some((wager) => wager.id === fieldA.id)).toBe(false)

    // Add Come odds and another Field.
    session = updateWager(session, comeC.id, { oddsAmount: 20 }, rules)
    const secondField = bet('p1','field',10)
    session = add(session, secondField)

    // 3 · Hard 6 pays Place and Hardway while Field loses; Come 5 is untouched.
    turn = roll(session, 6, [3,3])
    expect(turn.preview.items.find((item) => item.wagerId === placeA.id)).toMatchObject({ outcome: 'win', netProfit: 28, remains: true })
    expect(turn.preview.items.find((item) => item.wagerId === hardB.id)).toMatchObject({ outcome: 'win', netProfit: 18, remains: true })
    expect(turn.preview.items.find((item) => item.wagerId === secondField.id)?.outcome).toBe('lose')
    expect(turn.preview.items.find((item) => item.wagerId === comeC.id)?.outcome).toBe('noChange')
    session = turn.session
    expect(session.rollHistory.at(-1)?.isHard).toBe(true)
    expect(session.shooter.rollCount).toBe(3)

    // 4 · Point 8 is made; line bets resolve, independent Come 5 and its odds persist.
    turn = roll(session, 8, [3,5])
    expect(turn.preview.items.find((item) => item.wagerId === passA.id)?.outcome).toBe('win')
    expect(turn.preview.items.find((item) => item.wagerId === dontB.id)?.outcome).toBe('lose')
    session = turn.session
    expect(session.point).toBeNull()
    expect(session.phase).toBe('betsOpen')
    expect(allWagers(session).find((wager) => wager.id === comeC.id)).toMatchObject({ destination: 5, oddsAmount: 20 })
    expect(allWagers(session).find((wager) => wager.id === placeA.id)?.working).toBe(false)

    // 5 · Come-out 11 wins a Field, leaves the shooter alive and preserves Come 5.
    const winningField = bet('p3','field',10)
    session = add(session, winningField)
    turn = roll(session, 11)
    expect(turn.preview.items.find((item) => item.wagerId === winningField.id)).toMatchObject({ outcome: 'win', netProfit: 10, stakeReturned: 10 })
    session = turn.session
    expect(session.point).toBeNull()
    expect(session.shooter.rollCount).toBe(5)
    expect(session.rollHistory.at(-1)?.semantic).toBe('comeOutNatural')
    expect(allWagers(session).some((wager) => wager.id === comeC.id)).toBe(true)

    // New line bets and a new point.
    const passA2 = bet('p1','pass',10,{ repeat: false })
    const dontB2 = bet('p2','dontPass',10,{ repeat: false })
    session = add(add(session, passA2), dontB2)
    turn = roll(session, 9)
    session = turn.session
    expect(session.point).toBe(9)
    expect(session.shooter.rollCount).toBe(6)

    // 7 · Simultaneous roll: Come 5 + odds wins, new Come travels, Field loses, unrelated point remains.
    const comeC2 = bet('p3','come',10)
    const fieldB = bet('p2','field',10)
    session = add(add(session, comeC2), fieldB)
    turn = roll(session, 5)
    expect(turn.preview.items.find((item) => item.wagerId === comeC.id)).toMatchObject({ outcome: 'win', netProfit: 40, stakeReturned: 30 })
    expect(turn.preview.items.find((item) => item.wagerId === comeC2.id)).toMatchObject({ outcome: 'move', destination: 5 })
    expect(turn.preview.items.find((item) => item.wagerId === fieldB.id)).toMatchObject({ outcome: 'lose' })
    session = turn.session
    expect(session.point).toBe(9)
    expect(allWagers(session).some((wager) => wager.id === comeC.id)).toBe(false)
    expect(allWagers(session).find((wager) => wager.id === comeC2.id)?.destination).toBe(5)

    // 8 · Seven-out pays Don't, loses Pass and Come, ends hand with exact count and red ribbon semantic.
    turn = roll(session, 7)
    expect(turn.preview.items.find((item) => item.wagerId === passA2.id)?.outcome).toBe('lose')
    expect(turn.preview.items.find((item) => item.wagerId === dontB2.id)?.outcome).toBe('win')
    expect(turn.preview.items.find((item) => item.wagerId === comeC2.id)?.outcome).toBe('lose')
    session = turn.session
    expect(session.point).toBeNull()
    expect(session.phase).toBe('handAccounting')
    expect(session.shooter.rollCount).toBe(8)
    expect(session.rollHistory).toHaveLength(8)
    expect(session.rollHistory.at(-1)).toMatchObject({ total: 7, semantic: 'sevenOut' })
    expect(allWagers(session).some((wager) => [passA2.id,dontB2.id,comeC2.id].includes(wager.id))).toBe(false)
  })
})
