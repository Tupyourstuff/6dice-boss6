import type { BoxNumber, HouseRules, Roll, Session, SettlementItem, SettlementPreview, Wager } from '../models/types'
import { aggregateSettlementAccounting } from './accounting'
import { wagerLabel } from './labels'
import { buyCommission, buyProfit, dontOddsProfit, fieldMultiplier, hardwayProfit, hornComponentAmounts, isCraps, layCommission, layProfit, passOddsProfit, placeProfit, straightProfit } from './payouts'

const uid = (prefix: string): string => `${prefix}-${crypto.randomUUID()}`
const boxes = [4, 5, 6, 8, 9, 10]

export const createRoll = (total: number, dice?: readonly [number, number]): Roll => {
  if (!Number.isInteger(total) || total < 2 || total > 12) throw new Error('Roll total must be between 2 and 12.')
  if (dice && (dice[0] + dice[1] !== total || dice.some((die) => die < 1 || die > 6))) throw new Error('Dice composition does not match the total.')
  return {
    id: uid('roll'),
    total,
    dice,
    isHard: Boolean(dice && dice[0] === dice[1]),
    createdAt: new Date().toISOString(),
    semantic: 'standard',
  }
}

const item = (
  wager: Wager,
  outcome: SettlementItem['outcome'],
  values: Partial<Omit<SettlementItem, 'wagerId' | 'playerId' | 'label' | 'outcome' | 'wagerAmount' | 'oddsAmount'>> = {},
): SettlementItem => ({
  wagerId: wager.id,
  playerId: wager.playerId,
  label: wagerLabel(wager),
  outcome,
  wagerAmount: wager.amount,
  oddsAmount: wager.oddsAmount ?? 0,
  grossProfit: 0,
  commission: 0,
  netProfit: 0,
  stakeReturned: 0,
  chipsDelivered: 0,
  remains: outcome === 'noChange' || outcome === 'move',
  note: '',
  ...values,
})

const winContract = (wager: Wager, oddsProfit = 0, includeOdds = true): SettlementItem => {
  const odds = wager.oddsAmount ?? 0
  const gross = wager.amount + oddsProfit
  const stake = wager.amount + odds
  return item(wager, 'win', {
    grossProfit: gross,
    netProfit: gross,
    stakeReturned: stake,
    chipsDelivered: gross + stake,
    remains: false,
    note: odds
      ? includeOdds
        ? `Flat and $${odds} odds resolve; both stakes return.`
        : `Flat wins; $${odds} OFF odds are protected and returned.`
      : 'Winning stake returns with profit.',
  })
}

const loseContract = (wager: Wager, includeOdds = true): SettlementItem => {
  const odds = wager.oddsAmount ?? 0
  const lost = wager.amount + (includeOdds ? odds : 0)
  return item(wager, 'lose', {
    netProfit: -lost,
    stakeReturned: includeOdds ? 0 : odds,
    chipsDelivered: includeOdds ? 0 : odds,
    remains: false,
    note: includeOdds || !odds ? `Collect $${lost}.` : `Collect $${wager.amount} flat; return $${odds} OFF odds.`,
  })
}

const evaluateWager = (wager: Wager, point: BoxNumber | null, roll: Roll, rules: HouseRules): SettlementItem => {
  const { total } = roll
  const odds = wager.oddsAmount ?? 0

  if (!wager.working && ['place', 'buy', 'lay', 'hardway'].includes(wager.family)) {
    return item(wager, 'noChange', { remains: true, note: 'OFF · ignored by this roll.' })
  }

  switch (wager.family) {
    case 'pass':
      if (point === null) {
        if (total === 7 || total === 11) return winContract(wager)
        if (isCraps(total)) return loseContract(wager)
        return item(wager, 'noChange', { remains: true, note: `Point ${total} established.` })
      }
      if (total === point) return winContract(wager, odds ? passOddsProfit(odds, point) : 0)
      if (total === 7) return loseContract(wager)
      return item(wager, 'noChange', { remains: true })

    case 'dontPass':
      if (point === null) {
        if (total === rules.dontBar) return item(wager, 'push', { stakeReturned: wager.amount, chipsDelivered: wager.amount, remains: false, note: `Bar ${rules.dontBar} · wager returned.` })
        if (isCraps(total)) return winContract(wager)
        if (total === 7 || total === 11) return loseContract(wager)
        return item(wager, 'noChange', { remains: true, note: `Point ${total} established.` })
      }
      if (total === point) return loseContract(wager)
      if (total === 7) return winContract(wager, odds ? dontOddsProfit(odds, point) : 0)
      return item(wager, 'noChange', { remains: true })

    case 'come':
      if (!wager.destination) {
        if (total === 7 || total === 11) return winContract(wager)
        if (isCraps(total)) return loseContract(wager)
        return item(wager, 'move', { destination: total as BoxNumber, remains: true, note: `Travels to ${total}.` })
      }
      if (total === wager.destination) {
        const oddsAreWorking = wager.oddsWorking !== false
        return winContract(wager, oddsAreWorking && odds ? passOddsProfit(odds, wager.destination) : 0, oddsAreWorking)
      }
      if (total === 7) return loseContract(wager, wager.oddsWorking !== false)
      return item(wager, 'noChange', { remains: true })

    case 'dontCome':
      if (!wager.destination) {
        if (total === rules.dontBar) return item(wager, 'push', { stakeReturned: wager.amount, chipsDelivered: wager.amount, remains: false, note: `Bar ${rules.dontBar} · wager returned.` })
        if (isCraps(total)) return winContract(wager)
        if (total === 7 || total === 11) return loseContract(wager)
        return item(wager, 'move', { destination: total as BoxNumber, remains: true, note: `Travels behind ${total}.` })
      }
      if (total === wager.destination) return loseContract(wager, wager.oddsWorking !== false)
      if (total === 7) {
        const oddsAreWorking = wager.oddsWorking !== false
        return winContract(wager, oddsAreWorking && odds ? dontOddsProfit(odds, wager.destination) : 0, oddsAreWorking)
      }
      return item(wager, 'noChange', { remains: true })

    case 'place':
      if (total === wager.target) {
        const profit = placeProfit(wager.amount, wager.target as BoxNumber)
        return item(wager, 'win', { grossProfit: profit, netProfit: profit, chipsDelivered: profit, remains: true, note: 'Original wager remains working.' })
      }
      if (total === 7) return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'Working wager collected.' })
      return item(wager, 'noChange', { remains: true })

    case 'buy':
      if (total === wager.target) {
        const gross = buyProfit(wager.amount, wager.target as BoxNumber)
        const vig = buyCommission(wager.amount, rules)
        return item(wager, 'win', { grossProfit: gross, commission: vig, netProfit: gross - vig, chipsDelivered: gross - vig, remains: true, note: `Vig $${vig}; original wager remains.` })
      }
      if (total === 7) return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'Working wager collected.' })
      return item(wager, 'noChange', { remains: true })

    case 'lay':
      if (total === wager.target) return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'Lay wager collected.' })
      if (total === 7) {
        const gross = layProfit(wager.amount, wager.target as BoxNumber)
        const vig = layCommission(gross, rules)
        return item(wager, 'win', { grossProfit: gross, commission: vig, netProfit: gross - vig, chipsDelivered: gross - vig, remains: true, note: `Vig $${vig}; original wager remains.` })
      }
      return item(wager, 'noChange', { remains: true })

    case 'field': {
      const multiplier = fieldMultiplier(total, rules)
      if (multiplier === null) return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'One-roll wager collected.' })
      const profit = wager.amount * multiplier
      return item(wager, 'win', { grossProfit: profit, netProfit: profit, stakeReturned: wager.amount, chipsDelivered: profit + wager.amount, remains: false, note: `Pays ${multiplier}:1; stake returns.` })
    }

    case 'hardway':
      if (total === 7) return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'Seven collects all working Hardways.' })
      if (total === wager.target) {
        if (roll.isHard) {
          const profit = hardwayProfit(wager.amount, wager.target)
          return item(wager, 'win', { grossProfit: profit, netProfit: profit, chipsDelivered: profit, remains: true, note: 'Hardway wins; original wager remains.' })
        }
        return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'Easy way collects the Hardway.' })
      }
      return item(wager, 'noChange', { remains: true })

    case 'straight': {
      if (total === wager.target) {
        const profit = straightProfit(wager.amount, wager.target as 2 | 3 | 11 | 12)
        return item(wager, 'win', { grossProfit: profit, netProfit: profit, stakeReturned: wager.amount, chipsDelivered: profit + wager.amount, remains: false, note: 'One-roll winning stake returns.' })
      }
      return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'One-roll wager collected.' })
    }
    case 'anySeven':
      if (total === 7) return item(wager, 'win', { grossProfit: wager.amount * 4, netProfit: wager.amount * 4, stakeReturned: wager.amount, chipsDelivered: wager.amount * 5, remains: false, note: 'Pays 4:1.' })
      return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'One-roll wager collected.' })
    case 'anyCraps':
      if (isCraps(total)) return item(wager, 'win', { grossProfit: wager.amount * 7, netProfit: wager.amount * 7, stakeReturned: wager.amount, chipsDelivered: wager.amount * 8, remains: false, note: 'Pays 7:1.' })
      return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'One-roll wager collected.' })
    case 'eleven':
      if (total === 11) return item(wager, 'win', { grossProfit: wager.amount * 15, netProfit: wager.amount * 15, stakeReturned: wager.amount, chipsDelivered: wager.amount * 16, remains: false, note: 'Pays 15:1.' })
      return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'One-roll wager collected.' })
    case 'ce': {
      if (wager.amount % 2 !== 0) return item(wager, 'noChange', { remains: true, note: 'Invalid C&E amount; edit before settlement.' })
      if (total === 11 || isCraps(total)) {
        const half = wager.amount / 2
        const winningGross = total === 11 ? half * 15 : half * 7
        const net = winningGross - half
        return item(wager, 'win', { grossProfit: winningGross, netProfit: net, stakeReturned: half, chipsDelivered: winningGross + half, remains: false, note: `Net includes the losing $${half} component.` })
      }
      return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'Both one-roll components lose.' })
    }
    case 'horn': case 'hornHigh': {
      if ([2, 3, 11, 12].includes(total)) {
        const parts = hornComponentAmounts(wager.amount, wager.family === 'hornHigh' ? wager.hornHigh : undefined)
        const winningStake = parts[total as 2 | 3 | 11 | 12]
        const winGross = straightProfit(winningStake, total as 2 | 3 | 11 | 12)
        const losingStake = wager.amount - winningStake
        const net = winGross - losingStake
        return item(wager, 'win', { grossProfit: winGross, netProfit: net, stakeReturned: winningStake, chipsDelivered: winGross + winningStake, remains: false, note: `Net subtracts $${losingStake} across losing Horn numbers.` })
      }
      return item(wager, 'lose', { netProfit: -wager.amount, remains: false, note: 'All four Horn numbers lose.' })
    }
  }
}

export const evaluateRoll = (session: Session, inputRoll: Roll, rules: HouseRules): SettlementPreview => {
  if (!session.active) throw new Error('The table is not open.')
  if (session.phase !== 'betsOpen') throw new Error('Finish the current transaction before entering another roll.')
  const wasComeOut = session.point === null
  const handEnded = session.point !== null && inputRoll.total === 7
  const establishesPoint = wasComeOut && boxes.includes(inputRoll.total)
  const nextPoint = establishesPoint
    ? inputRoll.total as BoxNumber
    : session.point !== null && (inputRoll.total === session.point || inputRoll.total === 7)
      ? null
      : session.point
  const roll: Roll = {
    ...inputRoll,
    semantic: handEnded
      ? 'sevenOut'
      : wasComeOut && (inputRoll.total === 7 || inputRoll.total === 11)
        ? 'comeOutNatural'
        : wasComeOut && [2, 3, 12].includes(inputRoll.total)
          ? 'comeOutCraps'
          : 'standard',
  }
  const items = session.players.flatMap((player) => player.wagers.map((wager) => evaluateWager(wager, session.point, roll, rules)))
  return {
    id: uid('settlement'),
    sessionId: session.id,
    sessionRevision: session.revision,
    roll,
    items,
    accounting: aggregateSettlementAccounting(items, session.players.map((player) => player.id)),
    nextPoint,
    establishesPoint,
    handEnded,
  }
}
