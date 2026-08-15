import { useEffect, useId, useRef, useState } from 'react'

export interface ChoiceOption<T extends string | number> {
  value: T
  label: string
}

interface ChoiceControlProps<T extends string | number> {
  label: string
  value: T
  options: readonly ChoiceOption<T>[]
  onChange: (value: T) => void
  className?: string
}

export function ChoiceControl<T extends string | number>({ label, value, options, onChange, className = '' }: ChoiceControlProps<T>) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const listId = useId()
  const selected = options.find((option) => option.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    const closeFromOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeFromEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', closeFromOutside)
    window.addEventListener('keydown', closeFromEscape)
    return () => {
      window.removeEventListener('pointerdown', closeFromOutside)
      window.removeEventListener('keydown', closeFromEscape)
    }
  }, [open])

  return (
    <div className={`choice-control ${className}`} ref={root}>
      <span className="choice-control__label">{label}</span>
      <button
        type="button"
        className="choice-control__trigger"
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        onClick={() => setOpen((current) => !current)}
      >
        <strong>{selected?.label}</strong><i aria-hidden="true">⌄</i>
      </button>
      {open && <div className="choice-control__popover" id={listId} role="listbox" aria-label={label}>
        {options.map((option) => <button
          type="button"
          role="option"
          aria-selected={option.value === value}
          className={option.value === value ? 'active' : ''}
          key={option.value}
          onClick={() => { onChange(option.value); setOpen(false) }}
        >{option.label}</button>)}
      </div>}
    </div>
  )
}

interface ChoiceGridProps<T extends string | number> {
  label: string
  value: T | null
  values: readonly T[]
  onChange: (value: T) => void
  prefix?: string
}

export function ChoiceGrid<T extends string | number>({ label, value, values, onChange, prefix = '' }: ChoiceGridProps<T>) {
  return (
    <div className="choice-grid-field">
      <span>{label}</span>
      <div className="choice-grid" role="group" aria-label={label}>
        {values.map((option) => <button
          type="button"
          aria-pressed={option === value}
          className={option === value ? 'active' : ''}
          key={option}
          onClick={() => onChange(option)}
        >{prefix}{option}</button>)}
      </div>
    </div>
  )
}
