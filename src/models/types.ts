export const BOX_NUMBERS = [4, 5, 6, 8, 9, 10] as const
export type BoxNumber = (typeof BOX_NUMBERS)[number]
export const HARD_NUMBERS = [4, 6, 8, 10] as const
export type HardNumber = (typeof HARD_NUMBERS)[number]
export const HORN_NUMBERS = [2, 3, 11, 12] as const
export type HornNumber = (typeof HORN_NUMBERS)[number]

export type WagerFamily =
  | 'pass'
  | 'dontPass'
  | 'come'
  | 'dontCome'
  | 'place'
  | 'buy'
  | 'lay'
  | 'field'
  | 'hardway'
  | 'straight'
  | 'anySeven'
  | 'anyCraps'
  | 'eleven'
  | 'horn'
  | 'hornHigh'
  | 'ce'

export type CommissionRounding = 'exact' | 'down' | 'nearest' | 'up'

export interface HouseRules {
  id: string
  name: string
  minimums: Record<string, number>
  maxPassOdds: number
  maxDontOdds: number
  field2: number
  field12: number
  dontBar: 2 | 12
  commissionRate: number
  commissionTiming: 'onWin'
  commissionRounding: CommissionRounding
  comeOutWorking: {
    place: boolean
    buy: boolean
    lay: boolean
    hardway: boolean
  }
}

export interface Wager {
  id: string
  playerId: string
  family: WagerFamily
  amount: number
  target?: BoxNumber | HardNumber | HornNumber
  destination?: BoxNumber
  oddsAmount?: number
  working: boolean
  workingOverride?: 'working' | 'off'
  repeat?: boolean
  oddsWorking?: boolean
  oddsWorkingOverride?: 'working' | 'off'
  hornHigh?: HornNumber
  createdAtRoll: number
}

export interface Player {
  id: string
  name: string
  wagers: Wager[]
}

export interface Shooter {
  playerId: string
  rollCount: number
}

export interface Roll {
  id: string
  total: number
  dice?: readonly [number, number]
  isHard: boolean
  createdAt: string
  semantic: 'standard' | 'comeOutNatural' | 'comeOutCraps' | 'sevenOut'
}

export interface GamingTotals {
  paid: number
  lost: number
  commission: number
  net: number
  settlements: number
}

export interface BuyInEntry {
  id: string
  amount: number
  createdAt: string
  kind: 'original' | 'rebuy'
}

export interface PendingRepeat {
  id: string
  playerId: string
  family: 'dontCome'
  amount: number
  createdAtRoll: number
}

export type TablePhase = 'betsOpen' | 'settlementPreview' | 'handAccounting' | 'handSummary'

export interface Session {
  id: string
  active: boolean
  players: Player[]
  shooterIndex: number
  shooter: Shooter
  point: BoxNumber | null
  phase: TablePhase
  rollHistory: Roll[]
  pendingRepeats: PendingRepeat[]
  sessionAccounting: Record<string, GamingTotals>
  handAccounting: Record<string, GamingTotals>
  lastHandSummary: Record<string, GamingTotals> | null
  buyIns: Record<string, BuyInEntry[]>
  revision: number
  committedTransactionIds: string[]
  openedAt: string
}

export type SettlementOutcome = 'win' | 'lose' | 'push' | 'move' | 'noChange'

export interface SettlementItem {
  wagerId: string
  playerId: string
  label: string
  outcome: SettlementOutcome
  wagerAmount: number
  oddsAmount: number
  grossProfit: number
  commission: number
  netProfit: number
  stakeReturned: number
  chipsDelivered: number
  remains: boolean
  /** A winning Come flat reserves its stake for a new bar wager on eleven. */
  rebookComeFlat?: true
  note: string
  destination?: BoxNumber
}

export interface SettlementPreview {
  id: string
  sessionId: string
  sessionRevision: number
  roll: Roll
  items: SettlementItem[]
  accounting: Record<string, GamingTotals>
  nextPoint: BoxNumber | null
  establishesPoint: boolean
  handEnded: boolean
}

export interface QuickPayResult {
  valid: boolean
  label: string
  wager: number
  grossProfit: number
  commission: number
  netProfit: number
  stakeReturned: number
  chipsDelivered: number
  remains: boolean
  explanation: string
  warning?: string
  error?: string
}
