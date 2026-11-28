import { useMemo, useState } from 'react'
import { hornFamilyForAmount, hornHighForAmount, hornNeedsHigh } from '../engine/horn'
import { moneyOnTable } from '../engine/accounting'
import { cleanUnitFor, validateWager } from '../engine/validation'
import { wagerLabel, FAMILY_LABELS } from '../engine/labels'
import { money } from '../engine/payouts'
import { oddsMaximum, oddsQuickOptions, wagerOddsPoint } from '../engine/odds'
import { isRepeatableWager, sortWagers } from '../engine/wagers'
import { BOX_NUMBERS, HARD_NUMBERS, HORN_NUMBERS, type BoxNumber, type HornNumber, type HouseRules, type Session, type Wager, type WagerFamily } from '../models/types'
import { Sheet } from './Sheet'
import { ChoiceControl, ChoiceGrid } from './ChoiceControl'

const families: WagerFamily[] = ['pass','dontPass','come','dontCome','place','buy','lay','field','hardway','straight','anySeven','anyCraps','eleven','horn','ce']
const targetFamilies = new Set<WagerFamily>(['place','buy','lay','hardway','straight'])
const workingFamilies = new Set<WagerFamily>(['place','buy','lay','hardway'])

const minimumFor = (family: WagerFamily, target: number, rules: HouseRules): number => {
  if (family === 'place') return rules.minimums[`place${target}`]
  if (family === 'straight') return rules.minimums[`straight${target}`]
  if (family === 'hornHigh' || family === 'horn') return rules.minimums.horn
  return rules.minimums[family] ?? 1
}

interface Props {
  session: Session
  rules: HouseRules
  selectedPlayerId: string
  onSelectPlayer: (id: string) => void
  onClose: () => void
  onAdd: (wager: Wager) => void
  onUpdate: (id: string, update: Partial<Pick<Wager, 'amount' | 'oddsAmount' | 'working' | 'repeat' | 'oddsWorking'>>) => void
  onTakeDown: (id: string) => void
}

export function ChipRail({ session, rules, selectedPlayerId, onSelectPlayer, onClose, onAdd, onUpdate, onTakeDown }: Props) {
  const [family, setFamily] = useState<WagerFamily>('place')
  const [target, setTarget] = useState<number>(6)
  const [hornHigh, setHornHigh] = useState<HornNumber | null>(null)
  const [amount, setAmount] = useState(12)
  const [error, setError] = useState('')
  const [oddsEditorId, setOddsEditorId] = useState<string | null>(null)
  const [oddsDraft, setOddsDraft] = useState('')
  const player = session.players.find((candidate) => candidate.id === selectedPlayerId) ?? session.players[0]
  const playerWagers = sortWagers(player.wagers)

  const draftFamily = family === 'horn' ? hornFamilyForAmount(amount) : family
  const needsHornHigh = family === 'horn' && hornNeedsHigh(amount)
  const draft = useMemo<Wager>(() => ({
    id: 'draft', playerId: player.id, family: draftFamily, amount, target: targetFamilies.has(family) ? target as Wager['target'] : undefined,
    working: workingFamilies.has(family) ? (session.point === null ? rules.comeOutWorking[family as keyof HouseRules['comeOutWorking']] : true) : true,
    hornHigh: family === 'horn' ? hornHighForAmount(amount, hornHigh) : undefined, createdAtRoll: session.rollHistory.length,
  }), [player.id, family, draftFamily, amount, target, hornHigh, session.point, session.rollHistory.length, rules])
  const validation = validateWager(draft, rules, session.point)
  const unit = cleanUnitFor(draft) ?? (family === 'horn' ? 4 : family === 'ce' ? 2 : 5)
  const firstEvenHorn = Math.ceil(rules.minimums.horn / 4) * 4
  const suggestions = family === 'horn'
    ? [...new Set([rules.minimums.horn, firstEvenHorn, firstEvenHorn + 1, firstEvenHorn + 4, firstEvenHorn + 5])].slice(0, 5)
    : Array.from({ length: 5 }, (_, index) => minimumFor(family, target, rules) + unit * index)

  const changeFamily = (next: WagerFamily) => {
    setFamily(next)
    const nextTarget = next === 'hardway' ? 6 : next === 'straight' ? 2 : 6
    setTarget(nextTarget)
    setAmount(minimumFor(next, nextTarget, rules))
    setHornHigh(null)
    setError('')
  }

  const changeAmount = (next: number) => {
    if (family === 'horn' && (!hornNeedsHigh(next) || !hornNeedsHigh(amount))) setHornHigh(null)
    setAmount(next)
    setError('')
  }

  const add = () => {
    if (!validation.valid) { setError(validation.errors[0]); return }
    onAdd({ ...draft, id: `wager-${crypto.randomUUID()}` })
    setError('')
  }

  const openOdds = (wager: Wager) => {
    setOddsEditorId((current) => current === wager.id ? null : wager.id)
    setOddsDraft(String(wager.oddsAmount ?? wager.amount))
    setError('')
  }

  const applyCustomOdds = (wager: Wager) => {
    const next = Number(oddsDraft)
    const point = wagerOddsPoint(wager, session.point)
    if (!point || !Number.isFinite(next) || next < 0 || next > oddsMaximum(wager, rules)) {
      setError(`Enter odds from $0 to ${money(oddsMaximum(wager, rules))}.`)
      return
    }
    onUpdate(wager.id, { oddsAmount: next })
    setOddsEditorId(null)
    setError('')
  }

  return (
    <Sheet title="Chip Rail" eyebrow="BETS OPEN" onClose={onClose} className="chip-rail">
      <div className="player-pills" role="tablist" aria-label="Select player">
        {session.players.map((candidate) => <button role="tab" aria-selected={candidate.id === player.id} className={candidate.id === player.id ? 'active' : ''} key={candidate.id} onClick={() => onSelectPlayer(candidate.id)}>{candidate.name}</button>)}
      </div>
      <div className="rail-scroll">
        <section className="active-bets">
          <div className="section-label"><span>ACTIVE WAGERS</span><b>{player.wagers.length} · {money(moneyOnTable(player))} ON TABLE</b></div>
          {player.wagers.length === 0 ? <p className="empty-state">No chips on the layout for {player.name}.</p> : playerWagers.map((wager) => {
            const increment = cleanUnitFor(wager) ?? 1
            const pressIncrement = wager.family === 'come' ? 10 : increment
            const oddsPoint = wagerOddsPoint(wager, session.point)
            const canOdds = ['pass','dontPass','come','dontCome'].includes(wager.family) && Boolean(oddsPoint)
            const lockedFlat = (wager.family === 'pass' && session.point !== null) || (wager.family === 'come' && Boolean(wager.destination))
            const oddsOptions = oddsPoint ? oddsQuickOptions(wager, oddsPoint, rules) : []
            const customOdds = Number(oddsDraft)
            const customValidation = oddsPoint && Number.isFinite(customOdds) && customOdds > 0
              ? validateWager({ ...wager, oddsAmount: customOdds }, rules, session.point)
              : null
            return <article className="active-wager" key={wager.id}>
              <div><strong>{wagerLabel(wager)}</strong><span>{money(wager.amount)}{wager.oddsAmount ? ` + ${money(wager.oddsAmount)} odds` : ''}</span></div>
              <div className="wager-state-line">
                {isRepeatableWager(wager) && <span>REPEAT {wager.repeat === false ? 'OFF' : 'ON'}</span>}
                {(wager.family === 'come' || wager.family === 'dontCome') && wager.destination && wager.oddsAmount ? <span>ODDS {wager.oddsWorking === false ? 'OFF · PROTECTED' : 'WORKING'}</span> : null}
              </div>
              <div className="wager-actions">
                {workingFamilies.has(wager.family) && <button className={wager.working ? 'working' : ''} onClick={() => onUpdate(wager.id, { working: !wager.working })}>{wager.working ? 'WORKING' : 'OFF'}</button>}
                {isRepeatableWager(wager) && <button className={wager.repeat === false ? '' : 'working'} onClick={() => onUpdate(wager.id, { repeat: wager.repeat === false })}>REPEAT {wager.repeat === false ? 'OFF' : 'ON'}</button>}
                {session.point === null && (wager.family === 'come' || wager.family === 'dontCome') && wager.destination && Boolean(wager.oddsAmount) && <button className={wager.oddsWorking === false ? '' : 'working'} onClick={() => onUpdate(wager.id, { oddsWorking: wager.oddsWorking === false })}>{wager.oddsWorking === false ? 'ODDS OFF' : 'ODDS WORKING'}</button>}
                {!lockedFlat && <button aria-label={`Reduce ${wagerLabel(wager)}`} disabled={wager.amount - increment <= 0} onClick={() => onUpdate(wager.id, { amount: wager.amount - increment })}>−</button>}
                {!lockedFlat && <button onClick={() => onUpdate(wager.id, { amount: wager.amount + pressIncrement })}>PRESS +{money(pressIncrement)}</button>}
                {canOdds && <button className={oddsEditorId === wager.id ? 'working' : ''} onClick={() => openOdds(wager)}>ODDS {wager.oddsAmount ? 'EDIT' : '+'}</button>}
                {!lockedFlat && <button className="danger" onClick={() => onTakeDown(wager.id)}>TAKE DOWN</button>}
              </div>
              {oddsEditorId === wager.id && oddsPoint && <div className="odds-editor">
                <div className="odds-editor__heading"><span>ODDS · MAX {money(oddsMaximum(wager, rules))}</span>{wager.oddsAmount ? <button onClick={() => { onUpdate(wager.id, { oddsAmount: 0 }); setOddsEditorId(null) }}>REMOVE</button> : null}</div>
                <div className="odds-quick-grid">{oddsOptions.map((option) => <button disabled={!option.allowed} className={`${wager.oddsAmount === option.amount ? 'active' : ''} ${option.clean ? '' : 'awkward'}`} key={option.multiplier} onClick={() => { onUpdate(wager.id, { oddsAmount: option.amount }); setOddsDraft(String(option.amount)) }}><strong>{option.multiplier}X</strong><span>{money(option.amount)}</span></button>)}<label><span>OTHER</span><input aria-label={`Custom odds for ${wagerLabel(wager)}`} type="number" min="0" max={oddsMaximum(wager, rules)} inputMode="decimal" value={oddsDraft} onChange={(event) => setOddsDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') applyCustomOdds(wager) }} /></label></div>
                {customValidation?.warnings[0] && <p className="odds-nudge">{customValidation.warnings[0]}</p>}
                <button className="odds-apply" onClick={() => applyCustomOdds(wager)}>APPLY OTHER</button>
              </div>}
            </article>
          })}
        </section>

        <section className="add-wager">
          <div className="section-label"><span>ADD WAGER</span><b>{player.name}</b></div>
          <div className="bet-builder">
            <ChoiceControl label="BET" value={family} options={families.map((value) => ({ value, label: FAMILY_LABELS[value] }))} onChange={changeFamily} />
            {targetFamilies.has(family) && <ChoiceGrid label="NUMBER" value={target} values={family === 'hardway' ? HARD_NUMBERS : family === 'straight' ? HORN_NUMBERS : BOX_NUMBERS} onChange={(value) => { setTarget(value); changeAmount(minimumFor(family, value, rules)) }} />}
            {needsHornHigh && <ChoiceGrid label="HIGH?" value={hornHigh} values={HORN_NUMBERS} onChange={setHornHigh} />}
          </div>
          <div className="chip-suggestions">{suggestions.map((value) => <button className={amount === value ? 'active' : ''} key={value} onClick={() => changeAmount(value)}>{money(value)}</button>)}<label><span>OTHER</span><input aria-label="Custom wager amount" type="number" min="1" inputMode="decimal" value={amount} onChange={(e) => changeAmount(Number(e.target.value))} /></label></div>
          {(error || validation.warnings[0]) && <p className={error ? 'field-error' : 'field-warning'}>{error || validation.warnings[0]}</p>}
          <button className="primary-button full-width" onClick={add}>PLACE {money(amount)} <span aria-hidden="true">＋</span></button>
        </section>
      </div>
    </Sheet>
  )
}
