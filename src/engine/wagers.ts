import type { Wager, WagerFamily } from '../models/types'

const familyOrder: Record<WagerFamily, number> = {
  pass: 0,
  dontPass: 1,
  come: 2,
  dontCome: 3,
  place: 4,
  buy: 5,
  lay: 6,
  hardway: 7,
  field: 8,
  anySeven: 9,
  anyCraps: 10,
  eleven: 11,
  straight: 12,
  horn: 13,
  hornHigh: 13,
  ce: 14,
}

export const isRepeatableWager = <T extends Pick<Wager, 'family'>>(wager: T): wager is T & { family: 'pass' | 'dontPass' | 'dontCome' } =>
  wager.family === 'pass' || wager.family === 'dontPass' || wager.family === 'dontCome'

export const normalizeRepeat = (wager: Wager): Wager => {
  if (isRepeatableWager(wager)) return { ...wager, repeat: wager.repeat ?? true }
  const { repeat: _legacyRepeat, ...flat } = wager
  return flat
}

const wagerNumber = (wager: Wager): number => wager.destination ?? wager.target ?? 0

export const sortWagers = (wagers: Wager[]): Wager[] => wagers
  .map((wager, index) => ({ wager, index }))
  .sort((left, right) => familyOrder[left.wager.family] - familyOrder[right.wager.family]
    || wagerNumber(left.wager) - wagerNumber(right.wager)
    || left.index - right.index)
  .map(({ wager }) => wager)
