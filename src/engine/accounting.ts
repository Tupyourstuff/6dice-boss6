import type { BuyInEntry, GamingTotals, Player, SettlementItem } from '../models/types'

export const emptyGamingTotals = (): GamingTotals => ({ paid: 0, lost: 0, commission: 0, net: 0, settlements: 0 })

export const mergeGamingTotals = (left: GamingTotals, right: GamingTotals): GamingTotals => ({
  paid: left.paid + right.paid,
  lost: left.lost + right.lost,
  commission: left.commission + right.commission,
  net: left.net + right.net,
  settlements: left.settlements + right.settlements,
})

export const settlementItemImpact = (entry: SettlementItem): GamingTotals => {
  if (entry.outcome === 'noChange' || entry.outcome === 'move') return emptyGamingTotals()
  const paid = Math.max(0, entry.grossProfit)
  const lost = Math.max(0, paid - entry.commission - entry.netProfit)
  return { paid, lost, commission: entry.commission, net: entry.netProfit, settlements: 1 }
}

export const aggregateSettlementAccounting = (items: SettlementItem[], playerIds: string[]): Record<string, GamingTotals> => {
  const totals = Object.fromEntries(playerIds.map((playerId) => [playerId, emptyGamingTotals()])) as Record<string, GamingTotals>
  for (const entry of items) totals[entry.playerId] = mergeGamingTotals(totals[entry.playerId] ?? emptyGamingTotals(), settlementItemImpact(entry))
  return totals
}

export const mergeAccountingRecords = (
  current: Record<string, GamingTotals>,
  addition: Record<string, GamingTotals>,
  playerIds: string[],
): Record<string, GamingTotals> => Object.fromEntries(playerIds.map((playerId) => [
  playerId,
  mergeGamingTotals(current[playerId] ?? emptyGamingTotals(), addition[playerId] ?? emptyGamingTotals()),
]))

export const moneyOnTable = (player: Player): number => player.wagers.reduce((sum, wager) => sum + wager.amount + (wager.oddsAmount ?? 0), 0)

export const totalBuyIn = (entries: BuyInEntry[]): number => entries.reduce((sum, entry) => sum + entry.amount, 0)

export const expectedStack = (entries: BuyInEntry[], gamingNet: number): number => totalBuyIn(entries) + gamingNet
