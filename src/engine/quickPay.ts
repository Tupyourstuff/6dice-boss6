import type { BoxNumber, HornNumber, HouseRules, QuickPayResult, WagerFamily } from '../models/types'
import { buyCommission, buyProfit, dontOddsProfit, hardwayProfit, hornComponentAmounts, layCommission, layProfit, passOddsProfit, placeProfit, straightProfit } from './payouts'

export type QuickPayKind = WagerFamily | 'passOdds' | 'dontPassOdds' | 'comeOdds' | 'dontComeOdds'

const result = (partial: Omit<QuickPayResult, 'valid'>): QuickPayResult => ({ valid: true, ...partial })
const invalid = (error: string, wager: number): QuickPayResult => ({
  valid: false,
  label: 'Invalid wager',
  wager,
  grossProfit: 0,
  commission: 0,
  netProfit: 0,
  stakeReturned: 0,
  chipsDelivered: 0,
  remains: false,
  explanation: '',
  error,
})

export const quickPay = (
  kind: QuickPayKind,
  amount: number,
  rules: HouseRules,
  target?: number,
  hornHigh?: HornNumber,
): QuickPayResult => {
  if (!Number.isFinite(amount) || amount <= 0) return invalid('Enter an amount greater than zero.', amount)
  const box = target as BoxNumber
  const minimumKey = kind === 'place' || kind === 'buy' || kind === 'lay'
    ? `place${target}`
    : kind === 'straight'
      ? `straight${target}`
      : kind === 'eleven'
        ? 'straight11'
        : kind === 'hornHigh'
          ? 'horn'
          : kind
  const minimum = rules.minimums[minimumKey]
  if (minimum && amount < minimum) return invalid(`House minimum is $${minimum}.`, amount)
  let grossProfit = 0
  let commission = 0
  let remains = false
  let label: string = kind
  let explanation = 'Winning wager settles at even money.'
  let stakeReturned = amount

  switch (kind) {
    case 'place':
      if (![4, 5, 6, 8, 9, 10].includes(box)) return invalid('Choose a box number.', amount)
      grossProfit = placeProfit(amount, box); remains = true; label = `Place ${box}`; stakeReturned = 0
      explanation = `Profit pays at ${box === 4 || box === 10 ? '9:5' : box === 5 || box === 9 ? '7:5' : '7:6'}; the original wager remains working.`
      break
    case 'buy':
      if (![4, 5, 6, 8, 9, 10].includes(box)) return invalid('Choose a box number.', amount)
      grossProfit = buyProfit(amount, box); commission = buyCommission(amount, rules); remains = true; label = `Buy ${box}`; stakeReturned = 0
      explanation = 'True-odds profit less the configured winning commission; original wager remains.'
      break
    case 'lay':
      if (![4, 5, 6, 8, 9, 10].includes(box)) return invalid('Choose a box number.', amount)
      grossProfit = layProfit(amount, box); commission = layCommission(grossProfit, rules); remains = true; label = `Lay ${box}`; stakeReturned = 0
      explanation = 'Reverse true-odds profit less commission based on the potential win.'
      break
    case 'passOdds': case 'comeOdds':
      if (![4, 5, 6, 8, 9, 10].includes(box)) return invalid('Choose the established point.', amount)
      grossProfit = passOddsProfit(amount, box); label = kind === 'passOdds' ? 'Pass Line Odds' : 'Come Odds'
      explanation = 'Contract odds resolve and the odds stake is returned.'
      break
    case 'dontPassOdds': case 'dontComeOdds':
      if (![4, 5, 6, 8, 9, 10].includes(box)) return invalid('Choose the established point.', amount)
      grossProfit = dontOddsProfit(amount, box); label = kind === 'dontPassOdds' ? "Don't Pass Odds" : "Don't Come Odds"
      explanation = 'Lay odds resolve and the odds stake is returned.'
      break
    case 'hardway':
      if (![4, 6, 8, 10].includes(target ?? 0)) return invalid('Choose 4, 6, 8 or 10.', amount)
      grossProfit = hardwayProfit(amount, target!); remains = true; stakeReturned = 0; label = `Hard ${target}`
      explanation = 'Hardway profit; original wager remains working.'
      break
    case 'straight':
      if (![2, 3, 11, 12].includes(target ?? 0)) return invalid('Choose 2, 3, 11 or 12.', amount)
      grossProfit = straightProfit(amount, target as HornNumber); label = `Single Number ${target}`
      explanation = 'One-roll proposition profit plus returned winning stake.'
      break
    case 'anySeven': grossProfit = amount * 4; label = 'Any Seven'; explanation = 'One-roll proposition pays 4:1.'; break
    case 'anyCraps': grossProfit = amount * 7; label = 'Any Craps'; explanation = 'One-roll proposition pays 7:1.'; break
    case 'eleven': grossProfit = amount * 15; label = 'Eleven · Yo'; explanation = 'One-roll proposition pays 15:1.'; break
    case 'field':
      if (![2, 3, 4, 9, 10, 11, 12].includes(target ?? 0)) return invalid('Choose a winning Field total.', amount)
      grossProfit = amount * (target === 2 ? rules.field2 : target === 12 ? rules.field12 : 1); label = `Field ${target}`
      explanation = `Field ${target} pays ${grossProfit / amount}:1.`
      break
    case 'ce': {
      if (![2, 3, 11, 12].includes(target ?? 0)) return invalid('Choose a Craps total or 11.', amount)
      if (amount % 2 !== 0) return invalid('C&E requires an even amount.', amount)
      const half = amount / 2
      const winGross = target === 11 ? half * 15 : half * 7
      grossProfit = winGross - half; stakeReturned = half; label = `C&E · ${target}`
      explanation = 'Net profit includes the losing half of the combined wager.'
      break
    }
    case 'horn': case 'hornHigh': {
      if (![2, 3, 11, 12].includes(target ?? 0)) return invalid('Choose the winning Horn number.', amount)
      if (kind === 'horn' && amount % 4 !== 0) return invalid('Equal Horn wagers must divide by four.', amount)
      if (kind === 'hornHigh' && (!hornHigh || amount % 4 === 0)) return invalid('Choose which Horn number is high for this uneven amount.', amount)
      const parts = hornComponentAmounts(amount, kind === 'hornHigh' ? hornHigh : undefined)
      const winningStake = parts[target as HornNumber]
      const winGross = straightProfit(winningStake, target as HornNumber)
      grossProfit = winGross - (amount - winningStake); stakeReturned = winningStake; label = `Horn${kind === 'hornHigh' && hornHigh ? ` · High ${hornHigh}` : ''} · ${target}`
      explanation = 'Net profit subtracts all losing Horn components; only the winning component stake returns.'
      break
    }
    case 'pass': case 'dontPass': case 'come': case 'dontCome':
      grossProfit = amount; label = kind === 'dontPass' ? "Don't Pass" : kind === 'dontCome' ? "Don't Come" : kind === 'pass' ? 'Pass Line' : 'Come'
      break
  }

  const netProfit = grossProfit - commission
  let warning: string | undefined
  if (['place', 'buy', 'passOdds', 'comeOdds'].includes(kind) && [4,5,6,8,9,10].includes(box)) {
    const unit = kind === 'place' ? (box === 6 || box === 8 ? 6 : 5) : box === 5 || box === 9 ? 2 : box === 6 || box === 8 ? 5 : 1
    if (amount % unit !== 0) warning = `Fractional chip payout. Use a multiple of $${unit} for a clean settlement.`
  }
  if (['lay', 'dontPassOdds', 'dontComeOdds'].includes(kind) && [4,5,6,8,9,10].includes(box)) {
    const unit = box === 4 || box === 10 ? 2 : box === 5 || box === 9 ? 3 : 6
    if (amount % unit !== 0) warning = `Fractional chip payout. Use a multiple of $${unit} for a clean settlement.`
  }
  return result({
    label,
    wager: amount,
    grossProfit,
    commission,
    netProfit,
    stakeReturned,
    chipsDelivered: netProfit + stakeReturned,
    remains,
    explanation,
    warning,
  })
}
