export type AppScreen = 'table' | 'roster' | 'pit' | 'quickPay'

const items: { id: AppScreen; label: string }[] = [
  { id: 'table', label: 'TABLE' },
  { id: 'roster', label: 'ROSTER' },
  { id: 'pit', label: 'THE PIT' },
  { id: 'quickPay', label: 'QUICK PAY' },
]

export function BottomNav({ active, onChange }: { active: AppScreen; onChange: (screen: AppScreen) => void }) {
  return (
    <nav className="bottom-nav" aria-label="Primary">
      {items.map((item) => (
        <button key={item.id} className={`${active === item.id ? 'active' : ''} ${item.id === 'pit' ? 'pit-label' : ''}`} onClick={() => onChange(item.id)}>
          {item.label}
        </button>
      ))}
    </nav>
  )
}
