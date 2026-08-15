import { useState } from 'react'
import { DEFAULT_HOUSE_RULES } from '../models/defaults'
import type { HouseRules } from '../models/types'
import { validateHouseRules } from '../engine/validation'

interface Props { rules: HouseRules; onChange: (rules: HouseRules) => void }

const NumericField = ({ label, value, onChange, step = 1, prefix = '$' }: { label: string; value: number; onChange: (value: number) => void; step?: number; prefix?: string }) => (
  <label className="setting-field"><span>{label}</span><span className="number-input"><em>{prefix}</em><input type="number" inputMode="decimal" min="0" step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} /></span></label>
)

export function PitScreen({ rules, onChange }: Props) {
  const [message, setMessage] = useState('')
  const patch = (next: HouseRules) => {
    const validation = validateHouseRules(next)
    setMessage(validation.errors[0] ?? '')
    if (validation.valid) onChange(next)
  }
  const minimum = (key: string, value: number) => patch({ ...rules, minimums: { ...rules.minimums, [key]: value } })
  const restore = () => {
    if (window.confirm('Restore every house rule to the House · $10 Base preset?')) onChange(structuredClone(DEFAULT_HOUSE_RULES))
  }
  return (
    <main className="content-screen page-shell pit-screen">
      <header className="screen-heading"><p className="eyebrow pit-label">HOUSE CONTROL</p><h1 className="pit-title">THE PIT</h1><p>{rules.name}. Rules remain on this device.</p></header>
      {message && <div className="error-banner" role="alert">{message}</div>}
      <div className="settings-stack">
        <details open><summary>TABLE LIMITS <span>Line & Come</span></summary><div className="settings-grid">
          <NumericField label="Pass Line" value={rules.minimums.pass} onChange={(v) => minimum('pass', v)} />
          <NumericField label="Don't Pass" value={rules.minimums.dontPass} onChange={(v) => minimum('dontPass', v)} />
          <NumericField label="Come" value={rules.minimums.come} onChange={(v) => minimum('come', v)} />
          <NumericField label="Don't Come" value={rules.minimums.dontCome} onChange={(v) => minimum('dontCome', v)} />
          <label className="setting-field"><span>Don't-side bar</span><select value={rules.dontBar} onChange={(e) => patch({ ...rules, dontBar: Number(e.target.value) as 2 | 12 })}><option value="12">Bar 12</option><option value="2">Bar 2</option></select></label>
        </div></details>
        <details><summary>BOX NUMBERS <span>Place minimums</span></summary><div className="settings-grid">
          {[4,5,6,8,9,10].map((number) => <NumericField key={number} label={`Place ${number}`} value={rules.minimums[`place${number}`]} onChange={(v) => minimum(`place${number}`, v)} />)}
        </div></details>
        <details><summary>PROPOSITIONS <span>One-roll minimums</span></summary><div className="settings-grid">
          <NumericField label="Field" value={rules.minimums.field} onChange={(v) => minimum('field', v)} />
          <NumericField label="Hardway" value={rules.minimums.hardway} onChange={(v) => minimum('hardway', v)} />
          <NumericField label="Horn" value={rules.minimums.horn} onChange={(v) => minimum('horn', v)} />
          <NumericField label="Any Seven" value={rules.minimums.anySeven} onChange={(v) => minimum('anySeven', v)} />
          <NumericField label="Any Craps" value={rules.minimums.anyCraps} onChange={(v) => minimum('anyCraps', v)} />
          <NumericField label="C&E" value={rules.minimums.ce} onChange={(v) => minimum('ce', v)} />
          {[2,3,11,12].map((number) => <NumericField key={`straight-${number}`} label={`Single Number ${number}`} value={rules.minimums[`straight${number}`]} onChange={(v) => minimum(`straight${number}`, v)} />)}
        </div></details>
        <details><summary>ODDS <span>Maximum multiples</span></summary><div className="settings-grid">
          <NumericField label="Pass / Come" value={rules.maxPassOdds} prefix="" onChange={(v) => patch({ ...rules, maxPassOdds: v })} />
          <NumericField label="Don't / Don't Come" value={rules.maxDontOdds} prefix="" onChange={(v) => patch({ ...rules, maxDontOdds: v })} />
        </div></details>
        <details><summary>FIELD <span>Special totals</span></summary><div className="settings-grid">
          <NumericField label="Field 2 pays" value={rules.field2} prefix="" onChange={(v) => patch({ ...rules, field2: v })} />
          <NumericField label="Field 12 pays" value={rules.field12} prefix="" onChange={(v) => patch({ ...rules, field12: v })} />
        </div></details>
        <details><summary>BUY / LAY <span>Commission</span></summary><div className="settings-grid">
          <NumericField label="Winning vig" value={rules.commissionRate * 100} prefix="%" step={0.25} onChange={(v) => patch({ ...rules, commissionRate: v / 100 })} />
          <label className="setting-field"><span>Rounding</span><select value={rules.commissionRounding} onChange={(e) => patch({ ...rules, commissionRounding: e.target.value as HouseRules['commissionRounding'] })}><option value="exact">Exact</option><option value="down">Down to dollar</option><option value="nearest">Nearest dollar</option><option value="up">Up to dollar</option></select></label>
        </div><p className="settings-note">Commission is collected only when the wager wins. Buy vig uses amount wagered; Lay vig uses potential win.</p></details>
        <details><summary>WORKING RULES <span>Come-out defaults</span></summary><div className="toggle-list">
          {(['place','buy','lay','hardway'] as const).map((family) => <label key={family}><span>{family.toUpperCase()}</span><input type="checkbox" checked={rules.comeOutWorking[family]} onChange={(e) => patch({ ...rules, comeOutWorking: { ...rules.comeOutWorking, [family]: e.target.checked } })} /></label>)}
        </div></details>
      </div>
      <button className="text-button danger restore-button" onClick={restore}>RESTORE HOUSE PRESET</button>
    </main>
  )
}
