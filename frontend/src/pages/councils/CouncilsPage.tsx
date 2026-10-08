import { useEffect, useRef, useState } from 'react'
import { CircleAlert, Crosshair, Loader2 } from 'lucide-react'

import { Footer } from '@/components/layout/Footer'
import { NavBar } from '@/components/layout/NavBar'
import { SearchBox } from '@/components/ui/SearchBox'
import { channelsFor } from '@/data/councilContacts'
import { COUNCILS } from '@/data/councils'
import { prefersReducedMotion } from '@/library/animation'
import { councilAt, findCouncil, lookupCouncils, suggestLocalities } from '@/library/search/councilSearch'
import { CouncilCard } from '@/pages/councils/CouncilCard'
import type { Council } from '@/types'

interface Choice {
  place: string
  councils: Council[]
}

interface Picked {
  council: Council
  via: string | null
}

function initial(councilId: string | null): Picked | null {
  const council = councilId ? findCouncil(councilId) : undefined
  return council ? { council, via: 'From the Explore map' } : null
}

function scrollToResult(node: HTMLDivElement) {
  return requestAnimationFrame(() =>
    node.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }),
  )
}

export function CouncilsPage({ councilId }: { councilId: string | null }) {
  const [picked, setPicked] = useState(() => initial(councilId))
  const [choice, setChoice] = useState<Choice | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const resultRef = useRef<HTMLDivElement>(null)
  const locationRequest = useRef<object | null>(null)
  const [seenId, setSeenId] = useState(councilId)
  if (seenId !== councilId) {
    setLocating(false)
    setSeenId(councilId)
    setPicked(initial(councilId))
    setChoice(null)
    setError(null)
  }

  const reveal = () => {
    scrollToResult(resultRef.current!)
  }

  // a council picked on the Explore map arrives in the url, so bring it into view too
  useEffect(() => {
    locationRequest.current = null
    const frame = councilId ? scrollToResult(resultRef.current!) : null
    return () => {
      locationRequest.current = null
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [councilId])

  const pick = (council: Council, via: string | null) => {
    locationRequest.current = null
    setLocating(false)
    setPicked({ council, via })
    setChoice(null)
    reveal()
  }

  const search = (query: string) => {
    locationRequest.current = null
    setLocating(false)
    setError(null)
    const result = lookupCouncils(query)

    switch (result.kind) {
      case 'empty':
        return setError('Enter your suburb or postcode, for example Sunshine or 3020.')
      case 'unknown':
        return setError(
          `We could not match "${result.query}" to a suburb in the ${COUNCILS.length} Greater Melbourne councils this site covers.`,
        )
      case 'found':
        if (result.councils.length === 1) return pick(result.councils[0], result.place)
        setPicked(null)
        setChoice(result)
        reveal()
    }
  }

  const locate = () => {
    const request = {}
    locationRequest.current = request
    setError(null)
    setLocating(true)

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        if (request !== locationRequest.current) return
        try {
          const council = await councilAt(coords.latitude, coords.longitude)
          if (request !== locationRequest.current) return
          if (council) return pick(council, 'Your location')
          setError('Your location is outside the Greater Melbourne councils this site covers. Try typing your suburb.')
        } catch {
          if (request !== locationRequest.current) return
          setError('We could not match your location right now. Try typing your suburb above.')
        } finally {
          if (request === locationRequest.current) setLocating(false)
        }
      },
      () => {
        if (request !== locationRequest.current) return
        setLocating(false)
        setError('We could not read your location. Allow location access, or type your suburb above.')
      },
      { timeout: 8000 },
    )
  }

  return (
    <div className="bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Councils" />

      <main className="mx-auto max-w-[760px] px-5 pb-24 pt-[120px] sm:pt-[150px]">
        <p className="label">Councils</p>
        <h1 className="mt-3.5 text-[clamp(38px,6.6vw,60px)] font-semibold leading-[1.02] tracking-[-0.04em] [text-wrap:balance]">
          Your council plants <span className="hl">the trees on your street.</span>
        </h1>
        <p className="mt-5 max-w-[54ch] text-[17px] leading-relaxed text-[var(--ink-2)]">
          Find which council covers your suburb, then use its own channels to ask for a tree or hand in
          a petition. We keep the links current; we never send anything for you.
        </p>

        <div className="mt-8">
          <SearchBox
            placeholder="Suburb or postcode"
            action="Find my council"
            invalid={!!error}
            suggest={suggestLocalities}
            onSearch={search}
            onChange={() => setError(null)}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)] px-5 py-2.5 text-[14px] text-[var(--ink-2)] shadow-[var(--shadow-card)] transition-colors enabled:hover:border-[var(--leaf-line)] enabled:hover:text-[var(--leaf)] disabled:opacity-60"
          >
            {locating ? (
              <Loader2 size={15} strokeWidth={1.75} className="motion-safe:animate-spin" />
            ) : (
              <Crosshair size={15} strokeWidth={1.75} />
            )}
            {locating ? 'Finding your council…' : 'Use My Location'}
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="fade-up mt-4 flex max-w-[52ch] items-start gap-2 text-[13.5px] leading-relaxed text-[var(--heat)]"
          >
            <CircleAlert size={15} strokeWidth={2} className="mt-[3px] shrink-0" />
            {error}
          </p>
        )}

        <div ref={resultRef} className="scroll-mt-[96px] pt-7" aria-live="polite">
          {choice && (
            <div className="fade-up rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] px-6 py-5 shadow-[var(--shadow-card)]">
              <p className="label">Two or more councils</p>
              <h2 className="mt-1.5 text-[22px] font-semibold leading-tight tracking-[-0.03em]">
                {choice.place} sits in {choice.councils.length} councils.
              </h2>
              <p className="mt-2 max-w-[56ch] text-[14px] leading-relaxed text-[var(--ink-2)]">
                The boundary runs through the suburb, so it depends on your street. Choose the council
                that appears on your rates notice or bin.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {choice.councils.map((council) => (
                  <button
                    key={council.id}
                    type="button"
                    onClick={() => pick(council, choice.place)}
                    className="inline-flex items-baseline gap-2 rounded-full border border-[var(--line)] bg-[var(--field)] px-4 py-2.5 text-[14.5px] font-medium transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
                  >
                    {council.name}
                    {!channelsFor(council.id) && (
                      <span className="text-[11.5px] font-normal text-[var(--ink-3)]">not yet covered</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          {picked && <CouncilCard key={picked.council.id} council={picked.council} via={picked.via} />}
        </div>
      </main>

      <Footer />
    </div>
  )
}
