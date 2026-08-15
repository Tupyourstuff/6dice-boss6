import type { HouseRules, Player, Session, SettlementPreview, Wager } from '../models/types'
import { validateWager } from './validation'

const uid = (prefix: string): string => `${prefix}-${crypto.randomUUID()}`

export const createPlayers = (count = 3): Player[] =>
  Array.from({ length: count }, (_, index) => ({ id: uid('player'), name: `Player ${index + 1}`, wagers: [] }))

export const createSession = (players: Player[]): Session => {
  if (players.length < 1 || players.length > 6) throw new Error('A table requires between one and six players.')
  const cleanPlayers = players.map((player) => ({ ...player, wagers: [] }))
  return {
    id: uid('session'),
    active: true,
    players: cleanPlayers,
    shooterIndex: 0,
    shooter: { playerId: cleanPlayers[0].id, rollCount: 0 },
    point: null,
    phase: 'betsOpen',
    rollHistory: [],
    revision: 0,
    committedTransactionIds: [],
    openedAt: new Date().toISOString(),
  }
}

export const addWager = (session: Session, wager: Wager, rules: HouseRules): Session => {
  if (session.phase !== 'betsOpen') throw new Error('Wagers are locked during settlement.')
  if (!session.players.some((player) => player.id === wager.playerId)) throw new Error('Player is not seated at this table.')
  if ((wager.family === 'come' || wager.family === 'dontCome') && session.point === null) throw new Error('Come and Don\'t Come require an established table point.')
  const validation = validateWager(wager, rules, session.point)
  if (!validation.valid) throw new Error(validation.errors[0])
  return {
    ...session,
    revision: session.revision + 1,
    players: session.players.map((player) => player.id === wager.playerId ? { ...player, wagers: [...player.wagers, wager] } : player),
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

export const updateWager = (session: Session, wagerId: string, update: Partial<Pick<Wager, 'amount' | 'oddsAmount' | 'working'>>, rules: HouseRules): Session => {
  if (session.phase !== 'betsOpen') throw new Error('Wagers are locked during settlement.')
  const wager = session.players.flatMap((player) => player.wagers).find((candidate) => candidate.id === wagerId)
  if (!wager) throw new Error('Wager not found.')
  if (typeof update.amount === 'number' && ((wager.family === 'pass' && session.point !== null) || (wager.family === 'come' && wager.destination))) {
    throw new Error('The flat contract wager is locked; odds may still be changed.')
  }
  const nextWager = {
    ...wager,
    ...update,
    ...(typeof update.working === 'boolean' ? { workingOverride: update.working ? 'working' as const : 'off' as const } : {}),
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

export const commitSettlement = (session: Session, preview: SettlementPreview, rules: HouseRules): Session => {
  if (preview.sessionId !== session.id || preview.sessionRevision !== session.revision) throw new Error('The table changed after this preview. Re-enter the roll.')
  if (session.committedTransactionIds.includes(preview.id)) throw new Error('This settlement was already committed.')
  const byWager = new Map(preview.items.map((settlement) => [settlement.wagerId, settlement]))
  const players = session.players.map((player) => ({
    ...player,
    wagers: player.wagers.flatMap((wager) => {
      const settlement = byWager.get(wager.id)
      if (!settlement || !settlement.remains) return []
      if (settlement.outcome === 'move' && settlement.destination) return [{ ...wager, destination: settlement.destination }]
      const movesToComeOut = session.point !== null && preview.nextPoint === null
      const pointTurnsOn = session.point === null && preview.nextPoint !== null
      if ((movesToComeOut || pointTurnsOn) && ['place', 'buy', 'lay', 'hardway'].includes(wager.family)) {
        const family = wager.family as keyof HouseRules['comeOutWorking']
        const working = wager.workingOverride ? wager.workingOverride === 'working' : pointTurnsOn ? true : rules.comeOutWorking[family]
        return [{ ...wager, working }]
      }
      return [wager]
    }),
  }))
  return {
    ...session,
    players,
    point: preview.nextPoint,
    phase: preview.handEnded ? 'handSummary' : 'betsOpen',
    rollHistory: [...session.rollHistory, preview.roll],
    shooter: { ...session.shooter, rollCount: session.shooter.rollCount + 1 },
    revision: session.revision + 1,
    committedTransactionIds: [...session.committedTransactionIds.slice(-49), preview.id],
  }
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
    revision: session.revision + 1,
  }
}

export const endSession = (session: Session): Session => ({ ...session, active: false, revision: session.revision + 1 })
