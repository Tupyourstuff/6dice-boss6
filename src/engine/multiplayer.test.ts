import { describe, expect, it } from 'vitest'
import { DEFAULT_HOUSE_RULES as rules } from '../models/defaults'
import type { Session, Wager } from '../models/types'
import { migratePersistedState } from '../persistence/storage'
import { expectedStack, moneyOnTable } from './accounting'
import { quickPay } from './quickPay'
import { createRoll, evaluateRoll } from './settlement'
import { addBuyIn, addWager, advanceShooter, commitSettlement, createPlayers, createSession, showHandStreak, updateWager } from './state'

function bet(playerId: string, family: Wager['family'], amount: number, extras: Partial<Wager> = {}): Wager {
  return { id: crypto.randomUUID(), playerId, family, amount, working: true, createdAtRoll: 0, ...extras }
}

function settle(session: Session, total: number) {
  const preview = evaluateRoll(session, createRoll(total), rules)
  return commitSettlement(session, preview, rules)
}

describe('simultaneous table accounting', () => {
  it.each([4, 5])('reconciles every seat at a %i-player table across three full shooter rotations', (count) => {
    const roster = createPlayers(count)
    let session = createSession(roster)
    const sessionNets = roster.map(() => 0)
    for (const player of roster) session = addBuyIn(session, player.id, 500)

    // Hand-audited ledger for one unit: a $10 Field every roll, plus $12 Place 8,
    // $20 Buy 4, and a one-roll $2 C&E on 11. Line bets are accounted separately.
    const rolls = [
      { total: 6, paid: 0, lost: 10, vig: 0 },    // Come-out establishes 6.
      { total: 11, paid: 25, lost: 1, vig: 0 },   // Field and the Eleven half of C&E win.
      { total: 8, paid: 14, lost: 10, vig: 0 },
      { total: 4, paid: 50, lost: 0, vig: 1 },    // $40 Buy profit plus Field.
      { total: 8, paid: 14, lost: 10, vig: 0 },
      { total: 6, paid: 0, lost: 10, vig: 0 },    // Line and odds resolve.
      { total: 7, paid: 0, lost: 10, vig: 0 },    // Place and Buy are OFF.
      { total: 5, paid: 0, lost: 10, vig: 0 },    // Come-out establishes 5.
      { total: 8, paid: 14, lost: 10, vig: 0 },
      { total: 7, paid: 0, lost: 42, vig: 0 },    // Seven-out takes Field, Buy and Place.
    ]
    for (let hand = 0; hand < count * 3; hand++) {
      const handNets = roster.map(() => 0)
      const lines = roster.map((player, i) => {
        const side = (i + hand) % 2 ? 'dontPass' : 'pass'
        return bet(player.id, side, 10 * (i + 1), { repeat: false })
      })
      for (const line of lines) session = addWager(session, line, rules)

      for (const [r, roll] of rolls.entries()) {
        for (const [i, player] of roster.entries()) {
          const units = i + 1
          session = addWager(session, bet(player.id, 'field', 10 * units), rules)
          if (r === 1) {
            session = updateWager(session, lines[i].id, { oddsAmount: 30 * units }, rules)
            session = addWager(session, bet(player.id, 'place', 12 * units, { target: 8 }), rules)
            session = addWager(session, bet(player.id, 'buy', 20 * units, { target: 4 }), rules)
            session = addWager(session, bet(player.id, 'ce', 2 * units), rules)
          }
        }
        const preview = evaluateRoll(session, createRoll(roll.total), rules)
        session = commitSettlement(session, preview, rules)
        expect(() => commitSettlement(session, preview, rules)).toThrow()

        for (const [i, player] of roster.entries()) {
          const units = i + 1
          const passWin = r === 5 && lines[i].family === 'pass'
          const dontLoss = r === 5 && lines[i].family === 'dontPass'
          const paid = (roll.paid + (passWin ? 46 : 0)) * units
          const lost = (roll.lost + (dontLoss ? 40 : 0)) * units
          const commission = roll.vig * units
          const net = paid - lost - commission
          handNets[i] += net
          sessionNets[i] += net
          expect(preview.accounting[player.id]).toMatchObject({ paid, lost, commission, net })
          expect(session.handAccounting[player.id].net).toBe(handNets[i])
          expect(session.sessionAccounting[player.id].net).toBe(sessionNets[i])
          expect(expectedStack(session.buyIns[player.id], session.sessionAccounting[player.id].net)).toBe(500 + sessionNets[i])
        }
        expect(session.shooter).toEqual({ playerId: roster[hand % count].id, rollCount: r + 1 })
        if (r === 5) {
          // Reload midway through a hand with persistent wagers still on the layout.
          const saved = JSON.stringify({ version: 2, roster, session, houseRules: rules })
          session = migratePersistedState(JSON.parse(saved)).session!
        }
      }
      for (const [i, player] of session.players.entries()) {
        expect(session.lastHandSummary?.[player.id].net).toBe(handNets[i])
        expect(moneyOnTable(player)).toBe(0)
      }
      session = advanceShooter(showHandStreak(session))
    }
    expect(session.rollHistory).toHaveLength(count * 3 * rolls.length)
  })

  it.each([6, 7])('protects odds first attached after simultaneous Come travel and point made, on come-out %i', (total) => {
    const roster = createPlayers(4)
    let session = settle(createSession(roster), 6)
    const bars = roster.map((player, i) => bet(player.id, i % 2 ? 'dontCome' : 'come', 10))
    for (const bar of bars) session = addWager(session, bar, rules)
    session = settle(session, 6)
    expect(session.point).toBeNull()
    for (const bar of bars) session = updateWager(session, bar.id, { oddsAmount: 30 }, rules)
    const preview = evaluateRoll(session, createRoll(total), rules)
    for (const [i, item] of preview.items.entries()) {
      const wins = (bars[i].family === 'come') === (total === 6)
      expect(item.playerId).toBe(bars[i].playerId)
      expect(item.stakeReturned).toBe(wins ? 40 : 30)
      expect(preview.accounting[item.playerId].net).toBe(wins ? 10 : -10)
    }
  })
})

describe('physical payouts for combined bets', () => {
  it.each([
    { family: 'ce', amount: 2, total: 11, high: undefined, grossProfit: 15, netProfit: 14, stakeReturned: 1, chipsDelivered: 16 },
    { family: 'horn', amount: 8, total: 3, high: undefined, grossProfit: 30, netProfit: 24, stakeReturned: 2, chipsDelivered: 32 },
    { family: 'hornHigh', amount: 5, total: 12, high: 12, grossProfit: 60, netProfit: 57, stakeReturned: 2, chipsDelivered: 62 },
  ] as const)('matches both displays to the physical $family payout', ({ family, amount, total, high, ...expected }) => {
    let session = createSession(createPlayers(1))
    session = addWager(session, bet(session.players[0].id, family, amount, { hornHigh: high }), rules)
    expect(evaluateRoll(session, createRoll(total), rules).items[0]).toMatchObject(expected)
    expect(quickPay(family, amount, rules, total, high)).toMatchObject(expected)
  })
})
