import { useEffect, useMemo, useState } from 'react'
import { Brand } from '../components/Brand'
import { ChipRail } from '../components/ChipRail'
import { Sheet } from '../components/Sheet'
import { wagerLabel } from '../engine/labels'
import { moneyOnTable } from '../engine/accounting'
import { money } from '../engine/payouts'
import { commitSettlement, advanceShooter, showHandStreak } from '../engine/state'
import { createRoll, evaluateRoll } from '../engine/settlement'
import { sortWagers } from '../engine/wagers'
import type { HouseRules, Session, SettlementPreview, Wager } from '../models/types'
import { compactPlayerName } from '../utils/names'

interface Props {
  session: Session
  rules: HouseRules
  onSession: (session: Session) => void
  onNavigate: (screen: 'table' | 'roster' | 'pit' | 'quickPay') => void
  onEnd: () => void
  onAddWager: (wager: Wager) => void
  onUpdateWager: (id: string, update: Partial<Pick<Wager, 'amount' | 'oddsAmount' | 'working' | 'repeat' | 'oddsWorking'>>) => void
  onTakeDown: (id: string) => void
}

const dicePairs = (total: number): [number, number][] => {
  const pairs: [number, number][] = []
  for (let first = 1; first <= 6; first += 1) {
    const second = total - first
    if (second >= first && second <= 6) pairs.push([first, second])
  }
  return pairs
}

const rollClassName = (semantic: Session['rollHistory'][number]['semantic']): string => {
  if (semantic === 'comeOutNatural') return 'come-out-natural'
  if (semantic === 'comeOutCraps') return 'come-out-craps'
  if (semantic === 'sevenOut') return 'seven-out'
  return ''
}

const rollAccessibleLabel = (roll: Session['rollHistory'][number]): string => {
  if (roll.semantic === 'comeOutNatural') return `Come-out natural ${roll.total}`
  if (roll.semantic === 'comeOutCraps') return `Come-out craps ${roll.total}`
  if (roll.semantic === 'sevenOut') return 'Seven-out'
  return roll.isHard ? `Hard ${roll.total}` : `Roll ${roll.total}`
}

export function TableScreen({ session, rules, onSession, onNavigate, onEnd, onAddWager, onUpdateWager, onTakeDown }: Props) {
  const [selectedPlayerId, setSelectedPlayerId] = useState(session.players[0].id)
  const [railOpen, setRailOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [compositionTotal, setCompositionTotal] = useState<number | null>(null)
  const [preview, setPreview] = useState<SettlementPreview | null>(null)
  const [settling, setSettling] = useState(false)
  const shooter = session.players.find((player) => player.id === session.shooter.playerId) ?? session.players[0]
  const selected = session.players.find((player) => player.id === selectedPlayerId) ?? session.players[0]
  const recent = session.rollHistory.slice(-8)
  const activeTotal = session.players.reduce((sum, player) => sum + player.wagers.length, 0)
  const selectedWagers = sortWagers(selected.wagers)

  useEffect(() => {
    if (session.phase !== 'handSummary') return
    const timer = window.setTimeout(() => onSession(advanceShooter(session)), 7000)
    return () => window.clearTimeout(timer)
  }, [session, onSession])

  useEffect(() => {
    if (!settling) return
    const timer = window.setTimeout(() => {
      setPreview(null)
      setSettling(false)
    }, 360)
    return () => window.clearTimeout(timer)
  }, [settling])

  const chooseTotal = (total: number) => {
    if (preview) return
    const needsComposition = [4,6,8,10].includes(total) && session.players.some((player) => player.wagers.some((wager) => wager.family === 'hardway' && wager.target === total && wager.working))
    if (needsComposition) { setCompositionTotal(total); return }
    setPreview(evaluateRoll(session, createRoll(total), rules))
  }

  const chooseComposition = (dice: readonly [number, number]) => {
    setPreview(evaluateRoll(session, createRoll(compositionTotal!, dice), rules))
    setCompositionTotal(null)
  }

  const settle = () => {
    if (!preview || settling) return
    onSession(commitSettlement(session, preview, rules))
    setSettling(true)
  }

  const affected = useMemo(() => preview?.items.filter((item) => item.outcome !== 'noChange') ?? [], [preview])

  if (session.phase === 'handAccounting' && !settling) {
    const summary = session.lastHandSummary ?? session.handAccounting
    const activePlayers = session.players.filter((player) => (summary[player.id]?.settlements ?? 0) > 0)
    return <main className="player-hand-accounting page-shell">
      <header><Brand compact /><p className="eyebrow">SEVEN-OUT · {compactPlayerName(shooter.name).toUpperCase()}’S HAND</p><h1>Player hand P/L</h1><p>Entire hand · gaming results only</p></header>
      <section className="hand-accounting-list" aria-label="Player hand profit and loss">{activePlayers.length ? activePlayers.map((player) => {
        const total = summary[player.id]
        return <article className="hand-accounting-row" key={player.id}><h2>{player.name}</h2><dl><div><dt>Paid</dt><dd className={total.paid > 0 ? 'money-positive' : ''}>{total.paid > 0 ? '+' : ''}{money(total.paid)}</dd></div><div><dt>Lost</dt><dd className={total.lost > 0 ? 'money-negative' : ''}>{total.lost > 0 ? '−' : ''}{money(total.lost)}</dd></div>{total.commission > 0 && <div><dt>Commission</dt><dd>−{money(total.commission)}</dd></div>}</dl><div className={`hand-net ${total.net > 0 ? 'money-positive' : total.net < 0 ? 'money-negative' : ''}`}><span>NET</span><strong>{total.net > 0 ? '+' : total.net < 0 ? '−' : ''}{money(Math.abs(total.net))}</strong></div></article>
      }) : <p className="empty-state">No gaming settlements during this hand.</p>}</section>
      <button className="primary-button full-width hand-accounting-continue" onClick={() => onSession(showHandStreak(session))}>CONTINUE TO HAND</button>
    </main>
  }

  if (session.phase === 'handSummary') {
    return <main className="hand-summary"><div className="hand-summary__content"><Brand compact /><p className="eyebrow">{compactPlayerName(shooter.name).toUpperCase()}’S HAND</p><strong>{session.shooter.rollCount}</strong><span>ROLLS</span><button onClick={() => onSession(advanceShooter(session))}>NEXT SHOOTER</button></div></main>
  }

  return (
    <main className="table-screen page-shell">
      <div inert={Boolean(preview || railOpen || menuOpen || compositionTotal)}>
      <header className="table-header">
        <Brand compact />
        <div className="shooter-status"><span>SHOOTER</span><strong title={shooter.name}>{compactPlayerName(shooter.name)}</strong><em>{session.shooter.rollCount} ROLLS</em></div>
        <button className="icon-button menu-button" onClick={() => setMenuOpen(true)} aria-label="Open table menu">•••</button>
      </header>

      <section className="point-deck">
        <div className={`point-status ${session.point ? 'point-status--on' : ''}`}><span>{session.point ? 'POINT' : 'COME-OUT'}</span><strong>{session.point ?? 'OFF'}</strong></div>
        <div className="number-strip" aria-label={session.point ? `Point is ${session.point}` : 'Point is off'}>
          {[4,5,6,8,9,10].map((number) => <button key={number} className={session.point === number ? 'point' : ''} onClick={() => setSelectedPlayerId(session.players.find((player) => player.wagers.some((wager) => wager.target === number || wager.destination === number))?.id ?? selectedPlayerId)}><span>{number}</span><i>{session.players.reduce((count, player) => count + player.wagers.filter((wager) => wager.target === number || wager.destination === number).length, 0) || ''}</i></button>)}
        </div>
      </section>

      <section className="roll-ribbon" aria-label="Recent rolls">
        <span className="eyebrow">LAST</span>
        <div>{recent.length ? recent.map((roll) => <span key={roll.id} className={rollClassName(roll.semantic)} aria-label={rollAccessibleLabel(roll)}><b>{roll.isHard ? `H${roll.total}` : roll.total}</b></span>) : <em>NO ROLLS</em>}</div>
      </section>

      <section className="player-focus">
        <div className="player-pills compact" role="tablist">{session.players.map((player) => <button role="tab" aria-selected={player.id === selected.id} aria-label={player.name} title={player.name} className={player.id === selected.id ? 'active' : ''} onClick={() => setSelectedPlayerId(player.id)} key={player.id}>{compactPlayerName(player.name)}</button>)}</div>
        <div className="player-summary"><div className="player-summary__stats"><span>ON LAYOUT<strong>{selected.wagers.length}</strong></span><span>ON TABLE<strong>{money(moneyOnTable(selected))}</strong></span></div><ul>{selectedWagers.slice(0, 3).map((wager) => <li key={wager.id}><span>{wagerLabel(wager)}</span><b>{money(wager.amount + (wager.oddsAmount ?? 0))}</b></li>)}{selected.wagers.length === 0 && <li className="muted">No active wagers</li>}{selected.wagers.length > 3 && <li className="muted">+{selected.wagers.length - 3} more in Chip Rail</li>}</ul></div>
      </section>

      <section className="roll-console">
        <div className="console-heading"><div><p className="eyebrow">PHYSICAL ROLL</p><h2>Report total</h2></div><span className="bets-state">● BETS OPEN</span></div>
        <div className="dice-grid">{Array.from({ length: 11 }, (_, index) => index + 2).map((total) => <button key={total} onClick={() => chooseTotal(total)}><span>{total}</span></button>)}</div>
      </section>

      <div className="table-dock"><button className={`chip-rail-button ${activeTotal > 0 ? 'is-active' : 'is-idle'}`} onClick={() => setRailOpen(true)}><span>CHIP RAIL</span><b>{activeTotal} ACTIVE</b></button></div>
      </div>

      {railOpen && <ChipRail session={session} rules={rules} selectedPlayerId={selectedPlayerId} onSelectPlayer={setSelectedPlayerId} onClose={() => setRailOpen(false)} onAdd={onAddWager} onUpdate={onUpdateWager} onTakeDown={onTakeDown} />}

      {compositionTotal && <Sheet title={`How was ${compositionTotal} made?`} eyebrow="DICE COMPOSITION" onClose={() => setCompositionTotal(null)}><div className="composition-grid">{dicePairs(compositionTotal).map((pair) => <button key={pair.join('-')} onClick={() => chooseComposition(pair)}><strong>{pair[0]} + {pair[1]}</strong>{pair[0] === pair[1] && <span>HARD</span>}</button>)}</div></Sheet>}

      {preview && <Sheet title={`Roll · ${preview.roll.isHard ? `Hard ${preview.roll.total}` : preview.roll.total}`} eyebrow={preview.handEnded ? 'SEVEN-OUT' : preview.establishesPoint ? `POINT ${preview.nextPoint} ESTABLISHED` : 'SETTLEMENT PREVIEW'} className="settlement-sheet">
        <div className="settlement-list">{affected.length === 0 ? <div className="empty-settlement"><strong>NO WAGERS AFFECTED</strong><span>{preview.establishesPoint ? `Point ${preview.nextPoint} is now on` : preview.nextPoint ? `Point remains ${preview.nextPoint}` : 'Table moves to come-out'}</span></div> : session.players.map((player) => {
          const items = affected.filter((entry) => entry.playerId === player.id)
          if (!items.length) return null
          return <section className="player-settlement" key={player.id}><h3>{player.name}</h3>{items.map((entry) => <article key={entry.wagerId} className={`settlement-item outcome-${entry.outcome}`}><div><strong>{entry.label} · {money(entry.wagerAmount)}</strong><span>{entry.note}</span></div><div className="outcome"><b>{entry.outcome.toUpperCase()}</b>{entry.netProfit !== 0 && <strong>{entry.netProfit > 0 ? '+' : '−'}{money(Math.abs(entry.netProfit))}</strong>}</div>{entry.commission > 0 && <small>Gross {money(entry.grossProfit)} · Vig {money(entry.commission)}</small>}{entry.stakeReturned > 0 && <small>Stake returned {money(entry.stakeReturned)} · Deliver {money(entry.chipsDelivered)}</small>}</article>)}</section>
        })}</div>
        <div className="settlement-actions"><button className="text-button" disabled={settling} onClick={() => setPreview(null)}>EDIT ROLL</button><button className={`settle-button ${settling ? 'settled' : ''}`} disabled={settling} onClick={settle}>{settling ? <><span>✓</span> SETTLED</> : <>SETTLE <span>□</span></>}</button></div>
      </Sheet>}

      {menuOpen && <Sheet title="Table Control" eyebrow="DICE BOSS" onClose={() => setMenuOpen(false)}><div className="menu-list"><button onClick={() => { setMenuOpen(false); onNavigate('roster') }}>ROSTER <span>Session bankroll · seating</span></button><button onClick={() => { setMenuOpen(false); onNavigate('pit') }} className="pit-label">THE PIT <span>House rules</span></button><button onClick={() => { setMenuOpen(false); onNavigate('quickPay') }}>QUICK PAY <span>Independent payout</span></button><button className="danger" onClick={onEnd}>CLOSE TABLE <span>Ends this session</span></button></div></Sheet>}
    </main>
  )
}
