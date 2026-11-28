import type { HouseRules, Player, Session } from '../models/types'
import { emptyGamingTotals } from '../engine/accounting'
import { DEFAULT_HOUSE_RULES } from '../models/defaults'
import { createPlayers } from '../engine/state'
import { validateHouseRules } from '../engine/validation'
import { normalizeRepeat } from '../engine/wagers'

const KEY = 'dice-boss:v1'
const SCHEMA_VERSION = 2

export interface PersistedState {
  version: number
  roster: Player[]
  houseRules: HouseRules
  session: Session | null
}

export const defaultPersistedState = (): PersistedState => ({
  version: SCHEMA_VERSION,
  roster: createPlayers(),
  houseRules: structuredClone(DEFAULT_HOUSE_RULES),
  session: null,
})

export const migratePersistedState = (state: PersistedState): PersistedState => {
  if (!state.session) return { ...state, version: SCHEMA_VERSION }
  const playerIds = state.session.players.map((player) => player.id)
  const blankAccounting = (): Record<string, ReturnType<typeof emptyGamingTotals>> => Object.fromEntries(
    playerIds.map((playerId) => [playerId, emptyGamingTotals()]),
  )
  return {
    ...state,
    version: SCHEMA_VERSION,
    session: {
      ...state.session,
      players: state.session.players.map((player) => ({
        ...player,
        wagers: player.wagers.map((wager) => ({
          ...normalizeRepeat(wager),
          ...((wager.family === 'come' || wager.family === 'dontCome') && wager.destination
            ? { oddsWorking: wager.oddsWorkingOverride ? wager.oddsWorkingOverride === 'working' : state.session?.point !== null }
            : {}),
        })),
      })),
      rollHistory: state.session.rollHistory.map((roll) => (
        (roll.semantic as string) === 'comeOutSeven'
          ? { ...roll, semantic: 'comeOutNatural' }
          : roll
      )),
      pendingRepeats: (state.session.pendingRepeats ?? []).filter((pending) => pending.family === 'dontCome'),
      sessionAccounting: state.session.sessionAccounting ?? blankAccounting(),
      handAccounting: state.session.handAccounting ?? blankAccounting(),
      lastHandSummary: state.session.lastHandSummary ?? null,
      buyIns: Object.fromEntries(playerIds.map((playerId) => [playerId, state.session?.buyIns?.[playerId] ?? []])),
    },
  }
}

export const loadState = (): PersistedState => {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultPersistedState()
    const parsed = JSON.parse(raw) as PersistedState
    if (![1, SCHEMA_VERSION].includes(parsed.version) || !Array.isArray(parsed.roster) || !validateHouseRules(parsed.houseRules).valid) return defaultPersistedState()
    return migratePersistedState(parsed)
  } catch {
    return defaultPersistedState()
  }
}

export const saveState = (state: PersistedState): void => {
  localStorage.setItem(KEY, JSON.stringify({ ...state, version: SCHEMA_VERSION }))
}
