import { useId, useRef, useState, type KeyboardEvent } from 'react'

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
  const [focusedValue, setFocusedValue] = useState(value)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const backdropPress = useRef(false)
  const dialogId = useId()
  const selected = options.find((option) => option.value === value) ?? options[0]

  function openPicker() {
    if (!dialog.current || !list.current) return
    // The native top layer escapes both the rail's scroller and the sheet's clipping.
    dialog.current.showModal()
    setOpen(true)
    const current = list.current.querySelector<HTMLButtonElement>('[aria-selected="true"]')
    if (current) {
      current.focus({ preventScroll: true })
      const optionBounds = current.getBoundingClientRect()
      const listBounds = list.current.getBoundingClientRect()
      if (optionBounds.bottom > listBounds.bottom) list.current.scrollTop += optionBounds.bottom - listBounds.bottom
      else if (optionBounds.top < listBounds.top) list.current.scrollTop += optionBounds.top - listBounds.top
    }
  }

  function navigateOptions(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'))
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    if (index < 0) return
    let next = index
    switch (event.key) {
      case 'ArrowUp': case 'ArrowLeft': next = Math.max(0, index - 1); break
      case 'ArrowDown': case 'ArrowRight': next = Math.min(buttons.length - 1, index + 1); break
      case 'Home': next = 0; break
      case 'End': next = buttons.length - 1; break
      default: return
    }
    event.preventDefault()
    buttons[next].focus()
  }

  return (
    <div className={`choice-control ${className}`}>
      <span className="choice-control__label">{label}</span>
      <button
        ref={trigger}
        type="button"
        className="choice-control__trigger"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-haspopup="dialog"
        onClick={openPicker}
      >
        <strong>{selected?.label}</strong><i aria-hidden="true">⌄</i>
      </button>
      <dialog
        ref={dialog}
        id={dialogId}
        className="choice-picker"
        aria-label={`Choose ${label.toLowerCase()}`}
        onClose={() => {
          setOpen(false)
          trigger.current?.focus({ preventScroll: true })
        }}
        onPointerDown={(event) => { backdropPress.current = event.target === event.currentTarget }}
        onClick={(event) => {
          if (backdropPress.current && event.target === event.currentTarget) dialog.current?.close()
        }}
      >
        <header className="choice-picker__header">
          <span>{label}</span>
          <button type="button" className="icon-button" aria-label="Close choices" onClick={() => dialog.current?.close()}>×</button>
        </header>
        <div className="choice-control__popover" role="listbox" aria-label={label} ref={list} onKeyDown={navigateOptions}>
          {options.map((option) => <button
            type="button"
            role="option"
            aria-selected={option.value === value}
            tabIndex={option.value === focusedValue ? 0 : -1}
            className={option.value === value ? 'active' : ''}
            key={option.value}
            onFocus={() => setFocusedValue(option.value)}
            onClick={() => { dialog.current?.close(); onChange(option.value) }}
          >{option.label}</button>)}
        </div>
      </dialog>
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
