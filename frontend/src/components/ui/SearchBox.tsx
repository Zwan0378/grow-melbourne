// Search field with a suggestion list under it; the Home and Councils pages feed it their own lists.
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowRight, Search } from 'lucide-react'

import type { SuburbSuggestion } from '@/types'

interface SearchBoxProps {
  placeholder: string
  action: string
  invalid: boolean
  suggest: (query: string) => SuburbSuggestion[]
  onSearch: (query: string) => void
  onChange: () => void
  autoFocus?: boolean
  onCancel?: () => void
}

export function SearchBox({
  placeholder,
  action,
  invalid,
  suggest,
  onSearch,
  onChange,
  autoFocus,
  onCancel,
}: SearchBoxProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const inputId = useId()
  const listId = useId()

  const options = open ? suggest(query) : []
  const needle = query.trim().toLowerCase()
  const byPostcode = /^\d/.test(needle)

  const choose = (name: string) => {
    setQuery(name)
    setOpen(false)
    setCursor(-1)
    onSearch(name)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setOpen(false)
    onSearch(query)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && onCancel) return onCancel()
    if (!options.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setCursor((cursor + step + options.length) % options.length)
    } else if (event.key === 'Enter' && cursor >= 0) {
      event.preventDefault()
      choose(options[cursor].name)
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <form
        onSubmit={submit}
        className="flex items-center gap-2 rounded-full border bg-[rgba(255,253,248,.86)] py-2 pl-5 pr-2 shadow-[var(--shadow-card)] backdrop-blur-md transition-colors focus-within:border-[var(--leaf-line)]"
        style={{ borderColor: invalid ? 'rgba(217,45,32,.5)' : 'var(--line)' }}
      >
        <Search size={18} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
        <label htmlFor={inputId} className="sr-only">
          {placeholder}
        </label>
        <input
          id={inputId}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setCursor(-1)
            onChange()
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          autoComplete="off"
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={cursor >= 0 ? `${listId}-${cursor}` : undefined}
          aria-invalid={invalid}
          className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-[var(--ink-3)]"
        />
        <button
          type="submit"
          className="flex shrink-0 items-center gap-2 rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
        >
          <span className="max-sm:hidden">{action}</span>
          <ArrowRight size={16} strokeWidth={2} />
        </button>
      </form>

      {options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+8px)] z-20 m-0 list-none rounded-[22px] border border-[var(--line)] bg-[var(--card)] p-1.5 text-left shadow-[var(--shadow-card)]"
        >
          {options.map((option, index) => (
            <li
              key={option.name}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === cursor}
              onMouseDown={(event) => {
                event.preventDefault()
                choose(option.name)
              }}
              className={`flex cursor-pointer items-baseline justify-between gap-3 rounded-2xl px-4 py-2.5 text-[15px] ${
                index === cursor ? 'bg-[var(--leaf-soft)] text-[var(--leaf)]' : 'hover:bg-[var(--leaf-soft)] hover:text-[var(--leaf)]'
              }`}
            >
              <span className="min-w-0 truncate font-medium">
                {byPostcode ? (
                  option.name
                ) : (
                  <>
                    <span className="underline decoration-[var(--leaf-line)] underline-offset-[3px]">
                      {option.name.slice(0, needle.length)}
                    </span>
                    {option.name.slice(needle.length)}
                  </>
                )}
                {option.postcode && (
                  <span className="ml-2 font-tech text-[12.5px] font-normal text-[var(--ink-3)]">
                    {byPostcode ? (
                      <>
                        <span className="text-[var(--ink)]">{option.postcode.slice(0, needle.length)}</span>
                        {option.postcode.slice(needle.length)}
                      </>
                    ) : (
                      option.postcode
                    )}
                  </span>
                )}
              </span>
              <span className="whitespace-nowrap text-[12.5px] text-[var(--ink-3)]">{option.meta}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
