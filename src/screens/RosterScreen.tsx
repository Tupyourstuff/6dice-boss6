import { useState } from 'react'
import { expectedStack, totalBuyIn } from '../engine/accounting'
import { money } from '../engine/payouts'
import type { Player, Session } from '../models/types'

interface Props {
  roster: Player[]
  hasActiveSession: boolean
  session: Session | null
  onChange: (players: Player[]) => void
  onAddBuyIn: (playerId: string, amount: number) => void
}

const signedMoney = (value: number): string => `${value > 0 ? '+' : value < 0 ? '−' : ''}${money(Math.abs(value))}`

export function RosterScreen({ roster, hasActiveSession, session, onChange, onAddBuyIn }: Props) {
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const rename = (id: string, name: string) => onChange(roster.map((player) => player.id === id ? { ...player, name: name.slice(0, 32) } : player))
  const add = () => {
    if (roster.length >= 6) return
    onChange([...roster, { id: `player-${crypto.randomUUID()}`, name: `Player ${roster.length + 1}`, wagers: [] }])
  }
  const remove = (id: string) => {
    if (roster.length === 1) return
    onChange(roster.filter((player) => player.id !== id))
  }
  const addBuyIn = (playerId: string) => {
    const amount = Number(amounts[playerId])
    if (!Number.isFinite(amount) || amount <= 0) return
    onAddBuyIn(playerId, amount)
    setAmounts((current) => ({ ...current, [playerId]: '' }))
  }

  return (
    <main className="content-screen page-shell">
      <header className="screen-heading"><p className="eyebrow">SEATING</p><h1>Roster</h1><p>Up to six players. Names carry into the next table.</p></header>
      {hasActiveSession && <div className="notice">The open table keeps its current roster. Changes below apply next time.</div>}
      {session?.active && <section className="session-bankroll" aria-label="Active session bankroll">
        <div className="section-label"><span>SESSION BANKROLL</span><b>BUY-INS ARE NOT P/L</b></div>
        {session.players.map((player) => {
          const entries = session.buyIns?.[player.id] ?? []
          const gaming = session.sessionAccounting?.[player.id]?.net ?? 0
          const bought = totalBuyIn(entries)
          const stack = expectedStack(entries, gaming)
          return <details className="bankroll-player" key={player.id}>
            <summary><span><strong>{player.name}</strong><small>{entries.length ? `${entries.length} buy-in${entries.length === 1 ? '' : 's'} · ${money(bought)}` : 'No buy-in recorded'}</small></span><b className={gaming > 0 ? 'money-positive' : gaming < 0 ? 'money-negative' : ''}>{signedMoney(gaming)} P/L</b></summary>
            <div className="bankroll-detail">
              <dl className="bankroll-totals"><div><dt>Total buy-in</dt><dd>{money(bought)}</dd></div><div><dt>Session P/L</dt><dd className={gaming > 0 ? 'money-positive' : gaming < 0 ? 'money-negative' : ''}>{signedMoney(gaming)}</dd></div><div><dt>Expected stack</dt><dd>{stack < 0 ? '−' : ''}{money(Math.abs(stack))}</dd></div></dl>
              {entries.length > 0 && <ol className="buyin-ledger">{entries.map((entry) => <li key={entry.id}><span>{entry.kind === 'original' ? 'Original buy-in' : 'Rebuy'}</span><strong>{money(entry.amount)}</strong></li>)}</ol>}
              <div className="buyin-entry"><label><span>{entries.length ? 'REBUY' : 'ORIGINAL BUY-IN'}</span><span className="money-input"><b>$</b><input aria-label={`${entries.length ? 'Rebuy' : 'Original buy-in'} for ${player.name}`} type="number" min="1" inputMode="decimal" value={amounts[player.id] ?? ''} onChange={(event) => setAmounts((current) => ({ ...current, [player.id]: event.target.value }))} onKeyDown={(event) => { if (event.key === 'Enter') addBuyIn(player.id) }} /></span></label><button disabled={!Number.isFinite(Number(amounts[player.id])) || Number(amounts[player.id]) <= 0} onClick={() => addBuyIn(player.id)}>ADD</button></div>
            </div>
          </details>
        })}
        <p className="bankroll-caveat">Expected stack reflects recorded gameplay; Dice Boss cannot see chip transfers made outside the app.</p>
      </section>}
      <section className="roster-list" aria-label="Players">
        {roster.map((player, index) => (
          <div className="roster-row" key={player.id}>
            <span className="roster-seat">{String(index + 1).padStart(2, '0')}</span>
            <label><span className="sr-only">Player {index + 1} name</span><input value={player.name} onChange={(event) => rename(player.id, event.target.value)} onBlur={(event) => !event.target.value.trim() && rename(player.id, `Player ${index + 1}`)} /></label>
            <button className="text-button danger" disabled={roster.length === 1} onClick={() => remove(player.id)}>REMOVE</button>
          </div>
        ))}
      </section>
      <button className="secondary-button full-width" disabled={roster.length >= 6} onClick={add}>ADD PLAYER · {roster.length}/6</button>
    </main>
  )
}
