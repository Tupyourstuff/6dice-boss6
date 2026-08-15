import { useMemo, useState } from 'react'
import { ChoiceControl, ChoiceGrid } from '../components/ChoiceControl'
import { hornFamilyForAmount, hornHighForAmount, hornNeedsHigh } from '../engine/horn'
import { money } from '../engine/payouts'
import { quickPay, type QuickPayKind } from '../engine/quickPay'
import { HORN_NUMBERS, type HornNumber, type HouseRules } from '../models/types'

const options: { value: QuickPayKind; label: string }[] = [
  { value: 'place', label: 'Place' }, { value: 'buy', label: 'Buy' }, { value: 'lay', label: 'Lay' },
  { value: 'pass', label: 'Pass Line' }, { value: 'passOdds', label: 'Pass Odds' }, { value: 'dontPass', label: "Don't Pass" }, { value: 'dontPassOdds', label: "Don't Pass Odds" },
  { value: 'come', label: 'Come' }, { value: 'comeOdds', label: 'Come Odds' }, { value: 'dontCome', label: "Don't Come" }, { value: 'dontComeOdds', label: "Don't Come Odds" },
  { value: 'field', label: 'Field' }, { value: 'hardway', label: 'Hardway' }, { value: 'straight', label: 'Single Number' },
  { value: 'anySeven', label: 'Any Seven' }, { value: 'anyCraps', label: 'Any Craps' }, { value: 'eleven', label: 'Eleven · Yo' },
  { value: 'horn', label: 'Horn' }, { value: 'ce', label: 'C&E' },
]

const needsTarget = new Set<QuickPayKind>(['place','buy','lay','passOdds','dontPassOdds','comeOdds','dontComeOdds','field','hardway','straight','horn','ce'])

export function QuickPayScreen({ rules }: { rules: HouseRules }) {
  const [kind, setKind] = useState<QuickPayKind>('place')
  const [target, setTarget] = useState(6)
  const [amount, setAmount] = useState(24)
  const [high, setHigh] = useState<HornNumber | null>(null)
  const needsHornHigh = kind === 'horn' && hornNeedsHigh(amount)
  const calculationKind = kind === 'horn' ? hornFamilyForAmount(amount) : kind
  const calculation = useMemo(
    () => quickPay(calculationKind, amount, rules, target, kind === 'horn' ? hornHighForAmount(amount, high) : undefined),
    [calculationKind, amount, rules, target, kind, high],
  )
  const targetOptions = kind === 'hardway' ? [4,6,8,10] : ['straight','horn','ce'].includes(kind) ? [2,3,11,12] : kind === 'field' ? [2,3,4,9,10,11,12] : [4,5,6,8,9,10]

  const changeKind = (next: QuickPayKind) => {
    setKind(next)
    setTarget(next === 'hardway' ? 6 : ['straight','horn','ce'].includes(next) ? 2 : 6)
    setHigh(null)
  }

  const changeAmount = (next: number) => {
    if (kind === 'horn' && (!hornNeedsHigh(next) || !hornNeedsHigh(amount))) setHigh(null)
    setAmount(next)
  }

  return (
    <main className="content-screen page-shell quick-pay-screen">
      <header className="screen-heading"><p className="eyebrow">INDEPENDENT CALCULATOR</p><h1>Quick Pay</h1><p>Same rules engine. No open table required.</p></header>
      <section className="quick-pay-console">
        <ChoiceControl label="BET" value={kind} options={options} onChange={changeKind} />
        {needsTarget.has(kind) && <ChoiceGrid label={['passOdds','dontPassOdds','comeOdds','dontComeOdds'].includes(kind) ? 'POINT' : 'NUMBER'} value={target} values={targetOptions} onChange={setTarget} />}
        {needsHornHigh && <ChoiceGrid label="HIGH?" value={high} values={HORN_NUMBERS} onChange={setHigh} />}
        <label className="console-field"><span>AMOUNT</span><div className="money-entry"><b>$</b><input type="number" inputMode="decimal" min="1" value={amount} onChange={(event) => changeAmount(Number(event.target.value))} /></div></label>
      </section>
      <section className={`pay-result ${calculation.valid ? '' : 'pay-result--error'}`} aria-live="polite">
        <p className="eyebrow">{calculation.valid ? calculation.label.toUpperCase() : 'CHECK WAGER'}</p>
        {calculation.valid ? <>
          <div className="profit-number"><span>PROFIT</span><strong>{money(calculation.netProfit)}</strong></div>
          <dl className="money-breakdown"><div><dt>Wager</dt><dd>{money(calculation.wager)}</dd></div><div><dt>Gross win</dt><dd>{money(calculation.grossProfit)}</dd></div>{calculation.commission > 0 && <div><dt>Commission</dt><dd>−{money(calculation.commission)}</dd></div>}<div><dt>Stake returned</dt><dd>{money(calculation.stakeReturned)}</dd></div><div className="money-breakdown__total"><dt>Chips delivered</dt><dd>{money(calculation.chipsDelivered)}</dd></div></dl>
          <p className="result-note">{calculation.explanation}</p>
          {calculation.warning && <p className="field-warning">{calculation.warning}</p>}
        </> : <p>{calculation.error}</p>}
      </section>
    </main>
  )
}
