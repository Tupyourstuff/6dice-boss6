import { useCallback, useEffect, useState } from 'react'
import { BottomNav, type AppScreen } from '../components/BottomNav'
import { addBuyIn, addWager, createSession, endSession, takeDownWager, updateWager } from '../engine/state'
import type { HouseRules, Player, Session, Wager } from '../models/types'
import { defaultPersistedState, loadState, saveState, type PersistedState } from '../persistence/storage'
import { HomeScreen } from '../screens/HomeScreen'
import { PitScreen } from '../screens/PitScreen'
import { QuickPayScreen } from '../screens/QuickPayScreen'
import { RosterScreen } from '../screens/RosterScreen'
import { TableScreen } from '../screens/TableScreen'

export function App() {
  const [state, setState] = useState<PersistedState>(() => typeof window === 'undefined' ? defaultPersistedState() : loadState())
  const [screen, setScreen] = useState<AppScreen>('table')
  const [tableVisible, setTableVisible] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => saveState(state), [state])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  const setSession = useCallback((session: Session) => setState((current) => ({ ...current, session })), [])
  const setRules = (houseRules: HouseRules) => setState((current) => ({ ...current, houseRules }))
  const setRoster = (roster: Player[]) => setState((current) => ({ ...current, roster }))

  const openTable = () => {
    if (state.session?.active && !window.confirm('Replace the held table with a new table?')) return
    const session = createSession(state.roster)
    setState((current) => ({ ...current, session }))
    setTableVisible(true)
    setScreen('table')
  }

  const closeTable = () => {
    if (!state.session || !window.confirm('Close the active table? Session wagers and roll history will be cleared.')) return
    setState((current) => ({ ...current, session: current.session ? endSession(current.session) : null }))
    setTableVisible(false)
    setScreen('table')
  }

  const transact = (operation: (session: Session) => Session) => {
    if (!state.session) return
    try { setSession(operation(state.session)) } catch (error) { setToast(error instanceof Error ? error.message : 'Unable to change this wager.') }
  }

  const handleAdd = (wager: Wager) => transact((session) => addWager(session, wager, state.houseRules))
  const handleUpdate = (id: string, update: Partial<Pick<Wager, 'amount' | 'oddsAmount' | 'working' | 'repeat' | 'oddsWorking'>>) => transact((session) => updateWager(session, id, update, state.houseRules))
  const handleBuyIn = (playerId: string, amount: number) => transact((session) => addBuyIn(session, playerId, amount))
  const handleTakeDown = (id: string) => {
    if (!state.session) return
    try {
      const result = takeDownWager(state.session, id)
      setSession(result.session)
      setToast(`${result.stakeReturned.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 })} stake returned.`)
    } catch (error) { setToast(error instanceof Error ? error.message : 'Unable to take down this wager.') }
  }

  const liveConsole = screen === 'table' && tableVisible && state.session?.active
  return (
    <div className="app-frame">
      {liveConsole ? <TableScreen session={state.session!} rules={state.houseRules} onSession={setSession} onNavigate={(next) => { setScreen(next); setTableVisible(false) }} onEnd={closeTable} onAddWager={handleAdd} onUpdateWager={handleUpdate} onTakeDown={handleTakeDown} /> : <>
        {screen === 'table' && <HomeScreen rules={state.houseRules} session={state.session?.active ? state.session : null} onOpen={openTable} onResume={() => setTableVisible(true)} />}
        {screen === 'roster' && <RosterScreen roster={state.roster} hasActiveSession={Boolean(state.session?.active)} session={state.session?.active ? state.session : null} onChange={setRoster} onAddBuyIn={handleBuyIn} />}
        {screen === 'pit' && <PitScreen rules={state.houseRules} onChange={setRules} />}
        {screen === 'quickPay' && <QuickPayScreen rules={state.houseRules} />}
        <BottomNav active={screen} onChange={setScreen} />
      </>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}
