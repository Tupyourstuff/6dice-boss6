import type { HouseRules, Session } from '../models/types'
import { Brand } from '../components/Brand'

interface Props {
  rules: HouseRules
  session: Session | null
  onOpen: () => void
  onResume: () => void
}

export function HomeScreen({ rules, session, onOpen, onResume }: Props) {
  const lastRoll = session?.rollHistory.at(-1)
  const shooter = session?.players.find((player) => player.id === session.shooter.playerId)
  return (
    <main className="home-screen page-shell">
      <div className="home-glow" aria-hidden="true" />
      <header className="home-brand">
        <img src={`${import.meta.env.BASE_URL}pwa-512x512.png`} alt="Dice Boss translucent yellow die" className="home-icon" />
        <Brand />
        <p className="house-name">{rules.name.toUpperCase()}</p>
      </header>

      <section className="opening-panel" aria-label="Table controls">
        {session?.active && (
          <button className="resume-card" onClick={onResume}>
            <span className="eyebrow">TABLE HELD</span>
            <strong>RESUME TABLE</strong>
            <span className="resume-card__facts">
              {shooter?.name ?? 'Shooter'} · {session.point ? `Point ${session.point}` : 'Come-out'} · {session.players.length} players
              {lastRoll ? ` · Last ${lastRoll.isHard ? `H${lastRoll.total}` : lastRoll.total}` : ''}
            </span>
          </button>
        )}
        <button className="primary-button primary-button--open" onClick={onOpen}>OPEN TABLE <span aria-hidden="true">□</span></button>
        <p className="opening-note">Dealer reports the roll. Dice Boss handles the table.</p>
      </section>
    </main>
  )
}
