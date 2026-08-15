import { useMemo, useState } from 'react'
import { hornFamilyForAmount, hornHighForAmount, hornNeedsHigh } from '../engine/horn'
import { cleanUnitFor, validateWager } from '../engine/validation'
import { wagerLabel, FAMILY_LABELS } from '../engine/labels'
import { money } from '../engine/payouts'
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
  onUpdate: (id: string, update: Partial<Pick<Wager, 'amount' | 'oddsAmount' | 'working'>>) => void
  onTakeDown: (id: string) => void
}

export function ChipRail({ session, rules, selectedPlayerId, onSelectPlayer, onClose, onAdd, onUpdate, onTakeDown }: Props) {
  const [family, setFamily] = useState<WagerFamily>('place')
  const [target, setTarget] = useState<number>(6)
  const [hornHigh, setHornHigh] = useState<HornNumber | null>(null)
  const [amount, setAmount] = useState(12)
  const [error, setError] = useState('')
  const player = session.players.find((candidate) => candidate.id === selectedPlayerId) ?? session.players[0]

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

  const addOdds = (wager: Wager) => {
    const point = wager.family === 'pass' || wager.family === 'dontPass' ? session.point : wager.destination
    if (!point) { setError('Odds require an established parent point.'); return }
    const isDont = wager.family === 'dontPass' || wager.family === 'dontCome'
    const clean = isDont ? (point === 4 || point === 10 ? 2 : point === 5 || point === 9 ? 3 : 6) : (point === 5 || point === 9 ? 2 : point === 6 || point === 8 ? 5 : 1)
    const maximum = wager.amount * (isDont ? rules.maxDontOdds : rules.maxPassOdds)
    onUpdate(wager.id, { oddsAmount: Math.min((wager.oddsAmount ?? 0) + clean, maximum) })
  }

  return (
    <Sheet title="Chip Rail" eyebrow="BETS OPEN" onClose={onClose} className="chip-rail">
      <div className="player-pills" role="tablist" aria-label="Select player">
        {session.players.map((candidate) => <button role="tab" aria-selected={candidate.id === player.id} className={candidate.id === player.id ? 'active' : ''} key={candidate.id} onClick={() => onSelectPlayer(candidate.id)}>{candidate.name}</button>)}
      </div>
      <div className="rail-scroll">
        <section className="active-bets">
          <div className="section-label"><span>ACTIVE WAGERS</span><b>{player.wagers.length}</b></div>
          {player.wagers.length === 0 ? <p className="empty-state">No chips on the layout for {player.name}.</p> : player.wagers.map((wager) => {
            const increment = cleanUnitFor(wager) ?? 1
            const canOdds = ['pass','dontPass','come','dontCome'].includes(wager.family) && Boolean((wager.family === 'pass' || wager.family === 'dontPass') ? session.point : wager.destination)
            const lockedFlat = (wager.family === 'pass' && session.point !== null) || (wager.family === 'come' && Boolean(wager.destination))
            return <article className="active-wager" key={wager.id}>
              <div><strong>{wagerLabel(wager)}</strong><span>{money(wager.amount)}{wager.oddsAmount ? ` + ${money(wager.oddsAmount)} odds` : ''}</span></div>
              <div className="wager-actions">
                {workingFamilies.has(wager.family) && <button className={wager.working ? 'working' : ''} onClick={() => onUpdate(wager.id, { working: !wager.working })}>{wager.working ? 'WORKING' : 'OFF'}</button>}
                {!lockedFlat && <button aria-label={`Reduce ${wagerLabel(wager)}`} disabled={wager.amount - increment <= 0} onClick={() => onUpdate(wager.id, { amount: wager.amount - increment })}>−</button>}
                {!lockedFlat && <button onClick={() => onUpdate(wager.id, { amount: wager.amount + increment })}>PRESS +{money(increment)}</button>}
                {canOdds && <button onClick={() => addOdds(wager)}>ODDS +</button>}
                {!lockedFlat && <button className="danger" onClick={() => onTakeDown(wager.id)}>TAKE DOWN</button>}
              </div>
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
