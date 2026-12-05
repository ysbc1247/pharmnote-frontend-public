import { useEffect, useRef, useState } from 'react'

/** Keep the active IME buffer in the input; commit only complete text to routing. */
export function CompositionSearchInput({ value, onCommit, label, placeholder, id, name, type = 'text' }: {
  value: string
  onCommit: (value: string) => void
  label: string
  placeholder: string
  id?: string
  name?: string
  type?: 'text' | 'search'
}) {
  const [draft, setDraft] = useState(value)
  const composing = useRef(false)
  const committed = useRef(value)
  useEffect(() => {
    committed.current = value
    if (!composing.current) setDraft(value)
  }, [value])

  const commit = (text: string) => {
    if (text === committed.current) return
    committed.current = text
    onCommit(text)
  }

  return <input aria-label={label} placeholder={placeholder} value={draft}
    id={id} name={name} type={type} autoComplete="off" autoCapitalize="none" spellCheck={false}
    onCompositionStart={() => { composing.current = true }}
    onCompositionEnd={(event) => {
      composing.current = false
      const text = event.currentTarget.value
      setDraft(text)
      commit(text)
    }}
    onChange={(event) => {
      const text = event.currentTarget.value
      setDraft(text)
      if (!composing.current && !(event.nativeEvent as InputEvent).isComposing) commit(text)
    }} />
}
