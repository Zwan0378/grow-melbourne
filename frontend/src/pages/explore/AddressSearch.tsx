import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Search, X } from 'lucide-react'

import { suggestAddresses } from '@/library/search/addressSearch'
import type { GeocodeResult } from '@/types'

interface AddressSearchProps {
  value: string
  busy: boolean
  onChange: (value: string) => void
  onSearch: (place: GeocodeResult | string) => void
}

const MIN_CHARS = 3
const DEBOUNCE_MS = 350

// the text lives in the page so a map pick and a mode switch show up here too
export function AddressSearch({ value, busy, onChange, onSearch }: AddressSearchProps) {
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState<{ text: string; places: GeocodeResult[] | null }>({ text: '', places: [] })
  const [cursor, setCursor] = useState(-1)
  const listId = useId()

  const text = value.trim()
  const asking = open && text.length >= MIN_CHARS
  const answered = asking && found.text === text
  const options = answered ? (found.places ?? []) : []

  useEffect(() => {
    if (!asking) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      suggestAddresses(text, controller.signal)
        .then((places) => setFound({ text, places }))
        .catch((error: Error) => {
          if (error.name !== 'AbortError') setFound({ text, places: null })
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, asking])

  const choose = (place: GeocodeResult) => {
    onChange(place.displayName)
    setOpen(false)
    setCursor(-1)
    onSearch(place)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setOpen(false)
    // the list may already be closed, so only use a highlighted option that is still there
    onSearch(options[cursor] ?? value)
  }

  const clear = () => {
    onChange('')
    setOpen(false)
    setCursor(-1)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!options.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setCursor((cursor + step + options.length) % options.length)
    } else if (event.key === 'Escape') {
      setOpen(false)
      setCursor(-1)
    }
  }

  return (
    <div className="relative">
      <form
        onSubmit={submit}
        className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--field)] py-1 pl-4 pr-1.5 transition-colors focus-within:border-[var(--leaf-line)]"
      >
        <Search size={15} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
        <label htmlFor="address" className="sr-only">
          Street address
        </label>
        <input
          id="address"
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
            setOpen(true)
            setCursor(-1)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder="Your street address"
          autoComplete="off"
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={cursor >= 0 ? `${listId}-${cursor}` : undefined}
          className="min-w-0 flex-1 bg-transparent py-2 text-[14px] outline-none placeholder:text-[var(--ink-3)]"
        />
        {value && (
          <button
            type="button"
            onClick={clear}
            aria-label="Clear address"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--sunk)]"
          >
            <X size={13} strokeWidth={2} />
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="shrink-0 rounded-full bg-[var(--leaf)] px-4 py-2 text-[13.5px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.03] disabled:opacity-60"
        >
          {busy ? 'Checking…' : 'Analyse'}
        </button>
      </form>

      {answered && options.length === 0 && (
        <p className="mt-2 px-4 text-[12.5px] text-[var(--ink-3)]">
          {found.places ? 'No matching address yet. Keep typing the street and suburb.' : 'The address service is not responding.'}
        </p>
      )}

      {options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+8px)] z-20 m-0 list-none rounded-[20px] border border-[var(--line)] bg-[var(--card)] p-1.5 shadow-[var(--shadow-card)]"
        >
          {options.map((option, index) => (
            <li
              key={`${option.lat},${option.lng}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === cursor}
              onMouseDown={(event) => {
                event.preventDefault()
                choose(option)
              }}
              className={`cursor-pointer rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-snug ${
                index === cursor ? 'bg-[var(--leaf-soft)] text-[var(--leaf)]' : 'hover:bg-[var(--leaf-soft)] hover:text-[var(--leaf)]'
              }`}
            >
              {option.displayName}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
