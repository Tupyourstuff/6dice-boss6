import type { BuyInEntry, HouseRules, PendingRepeat, Player, Session, SettlementPreview, Wager } from '../models/types'
import { emptyGamingTotals, mergeAccountingRecords } from './accounting'
import { validateWager } from './validation'
import { isRepeatableWager, normalizeRepeat } from './wagers'

const uid = (prefix: string): string => `${prefix}-${crypto.randomUUID()}`

export const createPlayers = (count = 3): Player[] =>
  Array.from({ length: count }, (_, index) => ({ id: uid('player'), name: `Player ${index + 1}`, wagers: [] }))

export const createSession = (players: Player[]): Session => {
  if (players.length < 1 || players.length > 6) throw new Error('A table requires between one and six players.')
  const cleanPlayers = players.map((player) => ({ ...player, wagers: [] }))
  const accounting = Object.fromEntries(cleanPlayers.map((player) => [player.id, emptyGamingTotals()]))
  return {
    id: uid('session'),
    active: true,
    players: cleanPlayers,
    shooterIndex: 0,
    shooter: { playerId: cleanPlayers[0].id, rollCount: 0 },
    point: null,
    phase: 'betsOpen',
    rollHistory: [],
    pendingRepeats: [],
    sessionAccounting: structuredClone(accounting),
    handAccounting: structuredClone(accounting),
    lastHandSummary: null,
    buyIns: Object.fromEntries(cleanPlayers.map((player) => [player.id, []])),
    revision: 0,
    committedTransactionIds: [],
    openedAt: new Date().toISOString(),
  }
}

export const addWager = (session: Session, wager: Wager, rules: HouseRules): Session => {
  if (session.phase !== 'betsOpen') throw new Error('Wagers are locked during settlement.')
  if (!session.players.some((player) => player.id === wager.playerId)) throw new Error('Player is not seated at this table.')
  if ((wager.family === 'come' || wager.family === 'dontCome') && session.point === null) throw new Error('Come and Don\'t Come require an established table point.')
  const normalizedWager: Wager = {
    ...normalizeRepeat(wager),
    ...((wager.family === 'come' || wager.family === 'dontCome') && wager.destination && typeof wager.oddsWorking !== 'boolean'
      ? { oddsWorking: session.point !== null }
      : {}),
  }
  const validation = validateWager(normalizedWager, rules, session.point)
  if (!validation.valid) throw new Error(validation.errors[0])
  return {
    ...session,
    revision: session.revision + 1,
    players: session.players.map((player) => player.id === wager.playerId ? { ...player, wagers: [...player.wagers, normalizedWager] } : player),
  }
}

export const takeDownWager = (session: Session, wagerId: string): { session: Session; stakeReturned: number } => {
  if (session.phase !== 'betsOpen') throw new Error('Wagers are locked during settlement.')
  const wager = session.players.flatMap((player) => player.wagers).find((candidate) => candidate.id === wagerId)
  if (!wager) throw new Error('Wager not found.')
  if ((wager.family === 'pass' && session.point !== null) || (wager.family === 'come' && wager.destination)) throw new Error('Contract Pass and Come wagers cannot be taken down after a point is established.')
  return {
    session: {
      ...session,
      revision: session.revision + 1,
      players: session.players.map((player) => ({ ...player, wagers: player.wagers.filter((candidate) => candidate.id !== wagerId) })),
    },
    stakeReturned: wager.amount + (wager.oddsAmount ?? 0),
  }
}

export const updateWager = (
  session: Session,
  wagerId: string,
  update: Partial<Pick<Wager, 'amount' | 'oddsAmount' | 'working' | 'repeat' | 'oddsWorking'>>,
  rules: HouseRules,
): Session => {
  if (session.phase !== 'betsOpen') throw new Error('Wagers are locked during settlement.')
  const wager = session.players.flatMap((player) => player.wagers).find((candidate) => candidate.id === wagerId)
  if (!wager) throw new Error('Wager not found.')
  if (typeof update.amount === 'number' && ((wager.family === 'pass' && session.point !== null) || (wager.family === 'come' && wager.destination))) {
    throw new Error('The flat contract wager is locked; odds may still be changed.')
  }
  if (typeof update.repeat === 'boolean' && !isRepeatableWager(wager)) throw new Error("Repeat is only available for Pass, Don't Pass and Don't Come.")
  const nextWager = {
    ...wager,
    ...update,
    ...(typeof update.working === 'boolean' ? { workingOverride: update.working ? 'working' as const : 'off' as const } : {}),
    ...(typeof update.oddsWorking === 'boolean' ? { oddsWorkingOverride: update.oddsWorking ? 'working' as const : 'off' as const } : {}),
  }
  const validation = validateWager(nextWager, rules, session.point)
  if (!validation.valid) throw new Error(validation.errors[0])
  return {
    ...session,
    revision: session.revision + 1,
    players: session.players.map((player) => ({
      ...player,
      wagers: player.wagers.map((candidate) => candidate.id === wagerId ? nextWager : candidate),
    })),
  }
}

const repeatWager = (
  playerId: string,
  family: 'pass' | 'dontPass' | 'come' | 'dontCome',
  amount: number,
  createdAtRoll: number,
  id = uid('wager'),
): Wager => normalizeRepeat({ id, playerId, family, amount, working: true, createdAtRoll })

export const commitSettlement = (session: Session, preview: SettlementPreview, rules: HouseRules): Session => {
  if (preview.sessionId !== session.id || preview.sessionRevision !== session.revision) throw new Error('The table changed after this preview. Re-enter the roll.')
  if (session.committedTransactionIds.includes(preview.id)) throw new Error('This settlement was already committed.')
  const byWager = new Map(preview.items.map((settlement) => [settlement.wagerId, settlement]))
  const movesToComeOut = session.point !== null && preview.nextPoint === null
  const pointTurnsOn = session.point === null && preview.nextPoint !== null
  const pendingRepeats: PendingRepeat[] = [...(session.pendingRepeats ?? [])]
  const players = session.players.map((player) => ({
    ...player,
    wagers: player.wagers.flatMap((wager) => {
      const settlement = byWager.get(wager.id)
      if (!settlement) return [wager]
      if (!settlement.remains) {
        if (wager.family === 'come' && settlement.rebookComeFlat) {
          return [repeatWager(player.id, 'come', wager.amount, session.rollHistory.length + 1)]
        }
        if (!isRepeatableWager(wager) || wager.repeat === false) return []
        const family = wager.family
        if (family === 'dontCome' && preview.nextPoint === null) {
          pendingRepeats.push({ id: uid('wager'), playerId: wager.playerId, family, amount: wager.amount, createdAtRoll: session.rollHistory.length + 1 })
          return []
        }
        return [repeatWager(wager.playerId, family, wager.amount, session.rollHistory.length + 1)]
      }
      if (settlement.outcome === 'move' && settlement.destination) {
        return [{ ...wager, destination: settlement.destination, oddsWorking: preview.nextPoint !== null }]
      }
      if ((movesToComeOut || pointTurnsOn) && ['place', 'buy', 'lay', 'hardway'].includes(wager.family)) {
        const family = wager.family as keyof HouseRules['comeOutWorking']
        const working = wager.workingOverride ? wager.workingOverride === 'working' : pointTurnsOn ? true : rules.comeOutWorking[family]
        return [{ ...wager, working }]
      }
      if ((movesToComeOut || pointTurnsOn) && (wager.family === 'come' || wager.family === 'dontCome') && wager.destination) {
        const oddsWorking = wager.oddsWorkingOverride
          ? wager.oddsWorkingOverride === 'working'
          : pointTurnsOn
        return [{ ...wager, oddsWorking }]
      }
      return [wager]
    }),
  }))
  if (pointTurnsOn && pendingRepeats.length) {
    for (const pending of pendingRepeats) {
      const player = players.find((candidate) => candidate.id === pending.playerId)
      if (player) player.wagers.push(repeatWager(pending.playerId, pending.family, pending.amount, pending.createdAtRoll, pending.id))
    }
    pendingRepeats.length = 0
  }
  const playerIds = players.map((player) => player.id)
  const sessionAccounting = mergeAccountingRecords(session.sessionAccounting ?? {}, preview.accounting, playerIds)
  const handAccounting = mergeAccountingRecords(session.handAccounting ?? {}, preview.accounting, playerIds)
  return {
    ...session,
    players,
    point: preview.nextPoint,
    phase: preview.handEnded ? 'handAccounting' : 'betsOpen',
    rollHistory: [...session.rollHistory, preview.roll],
    pendingRepeats,
    sessionAccounting,
    handAccounting,
    lastHandSummary: preview.handEnded ? structuredClone(handAccounting) : session.lastHandSummary,
    shooter: { ...session.shooter, rollCount: session.shooter.rollCount + 1 },
    revision: session.revision + 1,
    committedTransactionIds: [...session.committedTransactionIds.slice(-49), preview.id],
  }
}

export const showHandStreak = (session: Session): Session => {
  if (session.phase !== 'handAccounting') throw new Error('The player hand summary is not active.')
  return { ...session, phase: 'handSummary', revision: session.revision + 1 }
}

export const advanceShooter = (session: Session): Session => {
  if (session.phase !== 'handSummary') throw new Error('The current hand has not ended.')
  const shooterIndex = (session.shooterIndex + 1) % session.players.length
  return {
    ...session,
    shooterIndex,
    shooter: { playerId: session.players[shooterIndex].id, rollCount: 0 },
    point: null,
    phase: 'betsOpen',
    handAccounting: Object.fromEntries(session.players.map((player) => [player.id, emptyGamingTotals()])),
    lastHandSummary: null,
    revision: session.revision + 1,
  }
}

export const addBuyIn = (session: Session, playerId: string, amount: number): Session => {
  if (!session.players.some((player) => player.id === playerId)) throw new Error('Player is not seated at this table.')
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Buy-in must be greater than zero.')
  const existing = session.buyIns?.[playerId] ?? []
  const entry: BuyInEntry = {
    id: uid('buyin'),
    amount,
    createdAt: new Date().toISOString(),
    kind: existing.length ? 'rebuy' : 'original',
  }
  return {
    ...session,
    buyIns: { ...(session.buyIns ?? {}), [playerId]: [...existing, entry] },
    revision: session.revision + 1,
  }
}

export const endSession = (session: Session): Session => ({ ...session, active: false, revision: session.revision + 1 })
