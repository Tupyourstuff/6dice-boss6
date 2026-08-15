import type { ReactNode } from 'react'

interface SheetProps {
  title: string
  eyebrow?: string
  onClose?: () => void
  children: ReactNode
  className?: string
}

export function Sheet({ title, eyebrow, onClose, children, className = '' }: SheetProps) {
  return (
    <div className="sheet-backdrop" role="presentation">
      <section className={`sheet ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet__handle" aria-hidden="true" />
        <header className="sheet__header">
          <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2>{title}</h2></div>
          {onClose && <button className="icon-button" onClick={onClose} aria-label={`Close ${title}`}>×</button>}
        </header>
        {children}
      </section>
    </div>
  )
}
