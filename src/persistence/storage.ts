import type { HouseRules, Player, Session } from '../models/types'
import { DEFAULT_HOUSE_RULES } from '../models/defaults'
import { createPlayers } from '../engine/state'
import { validateHouseRules } from '../engine/validation'

const KEY = 'dice-boss:v1'
const SCHEMA_VERSION = 1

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
  if (!state.session) return state
  return {
    ...state,
    session: {
      ...state.session,
      rollHistory: state.session.rollHistory.map((roll) => (
        (roll.semantic as string) === 'comeOutSeven'
          ? { ...roll, semantic: 'comeOutNatural' }
          : roll
      )),
    },
  }
}

export const loadState = (): PersistedState => {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultPersistedState()
    const parsed = JSON.parse(raw) as PersistedState
    if (parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.roster) || !validateHouseRules(parsed.houseRules).valid) return defaultPersistedState()
    return migratePersistedState(parsed)
  } catch {
    return defaultPersistedState()
  }
}

export const saveState = (state: PersistedState): void => {
  localStorage.setItem(KEY, JSON.stringify({ ...state, version: SCHEMA_VERSION }))
}
