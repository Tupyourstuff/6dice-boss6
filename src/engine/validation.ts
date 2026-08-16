import { BOX_NUMBERS, HARD_NUMBERS, HORN_NUMBERS, type HouseRules, type Wager } from '../models/types'
import { cleanOddsSuggestion, wagerOddsPoint } from './odds'

export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
}

const minimumKey = (wager: Wager): string => {
  if (['place', 'buy', 'lay'].includes(wager.family) && wager.target) return `place${wager.target}`
  if (wager.family === 'straight' && wager.target) return `straight${wager.target}`
  if (wager.family === 'eleven') return 'straight11'
  if (wager.family === 'hornHigh') return 'horn'
  return wager.family
}

export const cleanUnitFor = (wager: Wager): number | null => {
  if (wager.family === 'place') {
    return wager.target === 6 || wager.target === 8 ? 6 : 5
  }
  if (wager.family === 'come' || wager.family === 'pass') {
    if (!wager.destination || !wager.oddsAmount) return null
    return wager.destination === 5 || wager.destination === 9 ? 2 : wager.destination === 6 || wager.destination === 8 ? 5 : 1
  }
  if (wager.family === 'dontCome' || wager.family === 'dontPass' || wager.family === 'lay') {
    const point = wager.destination ?? wager.target
    if (!point) return null
    return point === 4 || point === 10 ? 2 : point === 5 || point === 9 ? 3 : 6
  }
  return null
}

export const validateWager = (wager: Wager, rules: HouseRules, mainPoint: number | null): ValidationResult => {
  const errors: string[] = []
  const warnings: string[] = []

  if (!Number.isFinite(wager.amount) || wager.amount <= 0) errors.push('Enter a wager greater than zero.')
  const min = rules.minimums[minimumKey(wager)] ?? 1
  if (wager.amount < min) errors.push(`House minimum is $${min}.`)

  if (['place', 'buy', 'lay'].includes(wager.family) && !BOX_NUMBERS.includes(wager.target as never)) {
    errors.push('Choose a valid box number: 4, 5, 6, 8, 9 or 10.')
  }
  if (wager.family === 'hardway' && !HARD_NUMBERS.includes(wager.target as never)) {
    errors.push('Hardways are available only on 4, 6, 8 and 10.')
  }
  if (wager.family === 'straight' && !HORN_NUMBERS.includes(wager.target as never)) {
    errors.push('Single Number propositions are available on 2, 3, 11 and 12.')
  }
  if (wager.family === 'horn' && wager.amount % 4 !== 0) {
    errors.push('Equal Horn wagers must divide evenly across four numbers.')
  }
  if (wager.family === 'hornHigh' && (!wager.hornHigh || wager.amount % 4 === 0)) {
    errors.push('Choose which Horn number is high for this uneven amount.')
  }
  if (wager.family === 'ce' && wager.amount % 2 !== 0) errors.push('C&E scales evenly in $2 increments.')
  if (wager.oddsAmount && wager.oddsAmount < 0) errors.push('Odds cannot be negative.')
  if (wager.oddsAmount) {
    const parentPoint = wagerOddsPoint(wager, mainPoint as typeof BOX_NUMBERS[number] | null)
    if (!parentPoint) errors.push('Odds require an established parent point.')
    const max = wager.family === 'dontPass' || wager.family === 'dontCome' ? rules.maxDontOdds : rules.maxPassOdds
    if (wager.oddsAmount > wager.amount * max) errors.push(`Odds exceed the ${max}X house maximum.`)
  }

  if (wager.oddsAmount) {
    const parentPoint = wagerOddsPoint(wager, mainPoint as typeof BOX_NUMBERS[number] | null)
    if (parentPoint) {
      const suggestion = cleanOddsSuggestion(wager, parentPoint, rules)
      if (suggestion !== null) warnings.push(`Clean payout: $${suggestion}.`)
    }
  } else {
    const unit = cleanUnitFor(wager)
    if (unit && wager.amount % unit !== 0) warnings.push(`This amount produces a fractional chip payout. Clean unit: $${unit}.`)
  }

  return { valid: errors.length === 0, errors, warnings }
}

export const validateHouseRules = (rules: HouseRules): ValidationResult => {
  const errors: string[] = []
  const numericValues = [
    ...Object.values(rules.minimums),
    rules.maxPassOdds,
    rules.maxDontOdds,
    rules.field2,
    rules.field12,
    rules.commissionRate,
  ]
  if (numericValues.some((value) => !Number.isFinite(value) || value < 0)) errors.push('All house values must be valid non-negative numbers.')
  if (Object.values(rules.minimums).some((value) => value <= 0)) errors.push('Wager minimums must be greater than zero.')
  if (rules.maxPassOdds <= 0 || rules.maxDontOdds <= 0) errors.push('Odds maximums must be greater than zero.')
  if (rules.field2 < 1 || rules.field12 < 1) errors.push('Field multipliers must be at least 1:1.')
  if (rules.commissionRate > 1) errors.push('Commission must be entered as a decimal, such as 0.05 for 5%.')
  if (![2, 12].includes(rules.dontBar)) errors.push("Don't-side bar number must be 2 or 12.")
  return { valid: errors.length === 0, errors, warnings: [] }
}
