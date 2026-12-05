import { useEffect, useId, useRef, useState } from 'react'

type Option = { value: string; label: string }
export function InventorySearchSelect({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [index, setIndex] = useState(0)
  const visible = options.filter(option => option.label.toLocaleLowerCase('ko-KR').includes(search.toLocaleLowerCase('ko-KR')))
  const active = Math.min(index, Math.max(0, visible.length - 1))
  useEffect(() => { if (open) input.current?.focus() }, [open])
  useEffect(() => { if (open) document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: 'nearest' }) }, [id, open, active, search])
  const choose = (next: string) => { onChange(next); setOpen(false); setSearch(''); button.current?.focus() }
  return <div className="inventory-search-select" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
    <span id={`${id}-label`}>{label}</span>
    <button ref={button} type="button" aria-labelledby={`${id}-label ${id}-value`} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => { setSearch(''); setIndex(0); setOpen(current => !current) }}><span id={`${id}-value`}>{options.find(option => option.value === value)?.label ?? '전체'}</span><span aria-hidden="true">▾</span></button>
    {open && <div className="inventory-select-popup">
      <input ref={input} role="combobox" aria-label={`${label} 검색`} aria-expanded="true" aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={visible.length ? `${id}-option-${active}` : undefined} value={search} onChange={event => { setSearch(event.target.value); setIndex(0) }} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false); button.current?.focus() }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setIndex(current => Math.max(0, Math.min(visible.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)))) }
        if (event.key === 'Enter' && visible[active]) { event.preventDefault(); choose(visible[active].value) }
      }} />
      <div id={`${id}-list`} role="listbox" aria-label={label}>{visible.map((option, optionIndex) => <button key={option.value} id={`${id}-option-${optionIndex}`} type="button" role="option" tabIndex={-1} aria-selected={value === option.value} className={optionIndex === active ? 'focused' : undefined} onMouseDown={event => event.preventDefault()} onClick={() => choose(option.value)}>{option.label}</button>)}</div>
      {!visible.length && <p role="status">검색 결과 없음</p>}
    </div>}
  </div>
}
