import type { BoxNumber, HouseRules, Wager } from '../models/types'

export interface OddsQuickOption {
  multiplier: number
  amount: number
  allowed: boolean
  clean: boolean
}

export const wagerOddsPoint = (wager: Wager, mainPoint: BoxNumber | null): BoxNumber | null => {
  if (wager.family === 'pass' || wager.family === 'dontPass') return mainPoint
  if (wager.family === 'come' || wager.family === 'dontCome') return wager.destination ?? null
  return null
}

export const oddsCleanUnit = (wager: Wager, point: BoxNumber): number => {
  const isDont = wager.family === 'dontPass' || wager.family === 'dontCome'
  if (isDont) return point === 4 || point === 10 ? 2 : point === 5 || point === 9 ? 3 : 6
  return point === 5 || point === 9 ? 2 : point === 6 || point === 8 ? 5 : 1
}

export const oddsMaximum = (wager: Wager, rules: HouseRules): number => wager.amount * (
  wager.family === 'dontPass' || wager.family === 'dontCome' ? rules.maxDontOdds : rules.maxPassOdds
)

export const cleanOddsSuggestion = (wager: Wager, point: BoxNumber, rules: HouseRules, amount = wager.oddsAmount ?? 0): number | null => {
  if (amount <= 0) return null
  const unit = oddsCleanUnit(wager, point)
  if (amount % unit === 0) return null
  const maximum = oddsMaximum(wager, rules)
  const candidates = [Math.floor(amount / unit) * unit, Math.ceil(amount / unit) * unit]
    .filter((candidate, index, all) => candidate > 0 && candidate <= maximum && all.indexOf(candidate) === index)
  if (!candidates.length) return null
  return candidates.sort((left, right) => Math.abs(amount - left) - Math.abs(amount - right) || left - right)[0]
}

export const oddsQuickOptions = (wager: Wager, point: BoxNumber, rules: HouseRules): OddsQuickOption[] => {
  const maximumMultiplier = wager.family === 'dontPass' || wager.family === 'dontCome' ? rules.maxDontOdds : rules.maxPassOdds
  const unit = oddsCleanUnit(wager, point)
  return [1, 2, 3, 4, 5].map((multiplier) => {
    const amount = wager.amount * multiplier
    return { multiplier, amount, allowed: multiplier <= maximumMultiplier, clean: amount % unit === 0 }
  })
}
