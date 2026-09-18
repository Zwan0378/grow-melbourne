import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Search, X } from 'lucide-react'

import { addressPlaces, localPlaces, type PlaceSuggestion } from '@/library/search/exploreSearch'
import type { Spot } from '@/types'

interface PlaceSearchProps {
  value: string
  spots: Spot[]
  busy: boolean
  note: string | null
  onChange: (value: string) => void
  onSubmit: (query: string) => void
  onSpot: (spot: Spot) => void
  onClear: () => void
}

const MIN_CHARS = 3
const DEBOUNCE_MS = 350

export function PlaceSearch({ value, spots, busy, note, onChange, onSubmit, onSpot, onClear }: PlaceSearchProps) {
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [found, setFound] = useState<{ text: string; places: PlaceSuggestion[] }>({ text: '', places: [] })
  const listId = useId()

  const text = value.trim()
  const near = open ? localPlaces(text, spots) : []
  const far = open && found.text === text ? found.places : []
  const options = [...near, ...far]

  useEffect(() => {
    if (!open || text.length < MIN_CHARS) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      addressPlaces(text, controller.signal)
        .then((places) => setFound({ text, places }))
        .catch(() => {})
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, open])

  const choose = (option: PlaceSuggestion) => {
    setOpen(false)
    setCursor(-1)
    if (option.spot) {
      onChange(option.spot.suburb)
      onSpot(option.spot)
      return
    }
    onChange(option.label)
    onSubmit(option.label)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setOpen(false)
    if (cursor >= 0 && options[cursor]) return choose(options[cursor])
    onSubmit(value)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') return setOpen(false)
    if (!options.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setCursor((cursor + step + options.length) % options.length)
    }
  }

  return (
    <div className="relative">
      <form
        onSubmit={submit}
        className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--field)] py-1 pl-4 pr-1.5 transition-colors focus-within:border-[var(--leaf-line)]"
      >
        <Search size={15} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
        <label htmlFor="q" className="sr-only">
          Search a suburb, street or council
        </label>
        <input
          id="q"
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
            setOpen(true)
            setCursor(-1)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder="Suburb, street or council"
          autoComplete="off"
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={cursor >= 0 ? `${listId}-${cursor}` : undefined}
          className="min-w-0 flex-1 bg-transparent py-2 text-[14px] outline-none placeholder:text-[var(--ink-3)]"
        />
        {value && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search"
            className="grid h-7 w-7 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--sunk)]"
          >
            <X size={13} strokeWidth={2} />
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="shrink-0 rounded-full bg-[var(--leaf)] px-4 py-2 text-[13.5px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.03] disabled:opacity-60"
        >
          {busy ? 'Finding…' : 'Go'}
        </button>
      </form>

      {note && (
        <p role="alert" className="mt-2 px-4 text-[12.5px] leading-relaxed text-[var(--heat)]">
          {note}
        </p>
      )}

      {options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+8px)] z-30 m-0 max-h-[340px] list-none overflow-auto rounded-[20px] border border-[var(--line)] bg-[var(--card)] p-1.5 shadow-[var(--shadow-pop)]"
        >
          {options.map((option, index) => (
            <li
              key={option.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === cursor}
              onMouseDown={(event) => {
                event.preventDefault()
                choose(option)
              }}
              className={`flex cursor-pointer items-baseline justify-between gap-3 rounded-2xl px-3.5 py-2.5 ${
                index === cursor ? 'bg-[var(--leaf-soft)]' : 'hover:bg-[var(--leaf-soft)]'
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-medium">{option.label}</span>
                {option.detail && (
                  <span className="mt-0.5 block truncate text-[12px] text-[var(--ink-3)]">{option.detail}</span>
                )}
              </span>
              <span className="shrink-0 whitespace-nowrap text-[11.5px] text-[var(--ink-3)]">{option.meta}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
