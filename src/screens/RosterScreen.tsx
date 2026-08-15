import type { Player } from '../models/types'

interface Props {
  roster: Player[]
  hasActiveSession: boolean
  onChange: (players: Player[]) => void
}

export function RosterScreen({ roster, hasActiveSession, onChange }: Props) {
  const rename = (id: string, name: string) => onChange(roster.map((player) => player.id === id ? { ...player, name: name.slice(0, 32) } : player))
  const add = () => {
    if (roster.length >= 6) return
    onChange([...roster, { id: `player-${crypto.randomUUID()}`, name: `Player ${roster.length + 1}`, wagers: [] }])
  }
  const remove = (id: string) => {
    if (roster.length === 1) return
    onChange(roster.filter((player) => player.id !== id))
  }

  return (
    <main className="content-screen page-shell">
      <header className="screen-heading"><p className="eyebrow">SEATING</p><h1>Roster</h1><p>Up to six players. Names carry into the next table.</p></header>
      {hasActiveSession && <div className="notice">The open table keeps its current roster. Changes below apply next time.</div>}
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
