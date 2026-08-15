import type { HornNumber, WagerFamily } from '../models/types'

export const hornNeedsHigh = (amount: number): boolean => Number.isFinite(amount) && amount > 0 && amount % 4 !== 0

export const hornFamilyForAmount = (amount: number): Extract<WagerFamily, 'horn' | 'hornHigh'> => (
  hornNeedsHigh(amount) ? 'hornHigh' : 'horn'
)

export const hornHighForAmount = (amount: number, high: HornNumber | null): HornNumber | undefined => (
  hornNeedsHigh(amount) ? high ?? undefined : undefined
)
