import type { BoxNumber, CommissionRounding, HouseRules, HornNumber } from '../models/types'

export interface Ratio {
  win: number
  risk: number
}

const trueOdds: Record<BoxNumber, Ratio> = {
  4: { win: 2, risk: 1 },
  5: { win: 3, risk: 2 },
  6: { win: 6, risk: 5 },
  8: { win: 6, risk: 5 },
  9: { win: 3, risk: 2 },
  10: { win: 2, risk: 1 },
}

const dontOdds: Record<BoxNumber, Ratio> = {
  4: { win: 1, risk: 2 },
  5: { win: 2, risk: 3 },
  6: { win: 5, risk: 6 },
  8: { win: 5, risk: 6 },
  9: { win: 2, risk: 3 },
  10: { win: 1, risk: 2 },
}

const placeOdds: Record<BoxNumber, Ratio> = {
  4: { win: 9, risk: 5 },
  5: { win: 7, risk: 5 },
  6: { win: 7, risk: 6 },
  8: { win: 7, risk: 6 },
  9: { win: 7, risk: 5 },
  10: { win: 9, risk: 5 },
}

export const multiplyRatio = (amount: number, ratio: Ratio): number =>
  (amount * ratio.win) / ratio.risk

export const placeProfit = (amount: number, target: BoxNumber): number =>
  multiplyRatio(amount, placeOdds[target])

export const passOddsProfit = (amount: number, point: BoxNumber): number =>
  multiplyRatio(amount, trueOdds[point])

export const dontOddsProfit = (amount: number, point: BoxNumber): number =>
  multiplyRatio(amount, dontOdds[point])

export const buyProfit = passOddsProfit
export const layProfit = dontOddsProfit

export const hardwayProfit = (amount: number, target: number): number =>
  amount * (target === 6 || target === 8 ? 9 : 7)

export const straightProfit = (amount: number, target: HornNumber): number =>
  amount * (target === 2 || target === 12 ? 30 : 15)

export const roundCommission = (value: number, mode: CommissionRounding): number => {
  switch (mode) {
    case 'down': return Math.floor(value)
    case 'nearest': return Math.round(value)
    case 'up': return Math.ceil(value)
    default: return value
  }
}

export const buyCommission = (amount: number, rules: HouseRules): number =>
  roundCommission(amount * rules.commissionRate, rules.commissionRounding)

export const layCommission = (potentialWin: number, rules: HouseRules): number =>
  roundCommission(potentialWin * rules.commissionRate, rules.commissionRounding)

export const fieldMultiplier = (total: number, rules: HouseRules): number | null => {
  if (total === 2) return rules.field2
  if (total === 12) return rules.field12
  return [3, 4, 9, 10, 11].includes(total) ? 1 : null
}

export const isCraps = (total: number): boolean => [2, 3, 12].includes(total)

export const hornComponentAmounts = (
  amount: number,
  high?: HornNumber,
): Record<HornNumber, number> => {
  const base = Math.floor(amount / 4)
  const remainder = amount - base * 4
  const result: Record<HornNumber, number> = { 2: base, 3: base, 11: base, 12: base }
  if (high) result[high] += remainder
  return result
}

export const combinedBetWin = (family: 'ce' | 'horn' | 'hornHigh', amount: number, total: HornNumber, high?: HornNumber) => {
  const stakeReturned = family === 'ce' ? amount / 2 : hornComponentAmounts(amount, high)[total]
  const grossProfit = family === 'ce'
    ? stakeReturned * (total === 11 ? 15 : 7)
    : straightProfit(stakeReturned, total)
  const chipsDelivered = grossProfit + stakeReturned
  return { grossProfit, stakeReturned, chipsDelivered, netProfit: chipsDelivered - amount }
}

export const money = (value: number): string =>
  value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(value) ? 0 : 2 })
