export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? 'brand--compact' : ''}`} aria-label="Dice Boss">
      <img className="brand__die" src={`${import.meta.env.BASE_URL}header-die.png`} alt="" aria-hidden="true" />
      <span className="brand__wordmark">DICE <b>BOSS</b></span>
    </div>
  )
}
