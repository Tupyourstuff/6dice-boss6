import type { Wager, WagerFamily } from '../models/types'

export const FAMILY_LABELS: Record<WagerFamily, string> = {
  pass: 'Pass Line',
  dontPass: "Don't Pass",
  come: 'Come',
  dontCome: "Don't Come",
  place: 'Place',
  buy: 'Buy',
  lay: 'Lay',
  field: 'Field',
  hardway: 'Hardway',
  straight: 'Single Number',
  anySeven: 'Any Seven',
  anyCraps: 'Any Craps',
  eleven: 'Eleven · Yo',
  horn: 'Horn',
  hornHigh: 'Horn',
  ce: 'C&E',
}

export const wagerLabel = (wager: Wager): string => {
  const base = FAMILY_LABELS[wager.family]
  if (wager.family === 'come' && wager.destination) return `Come ${wager.destination}`
  if (wager.family === 'dontCome' && wager.destination) return `Don't Come ${wager.destination}`
  if (wager.family === 'hornHigh' && wager.hornHigh) return `Horn · High ${wager.hornHigh}`
  if (wager.target) return `${base} ${wager.target}`
  return base
}
