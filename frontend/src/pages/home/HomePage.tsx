// Home page. Handles suburb search and geolocation; the sections below render
// once a suburb is chosen.
import { useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CircleAlert, Crosshair, Loader2, Search } from 'lucide-react'

import { Footer } from '@/components/layout/Footer'
import { NavBar } from '@/components/layout/NavBar'
import { SUBURB_NAME_COUNT } from '@/data/suburbs'
import { prefersReducedMotion } from '@/library/animationHelpers'
import { openHome } from '@/library/goHome'
import { lookupSuburb, suburbAt } from '@/library/suburbSearch'
import { CityComparison } from '@/pages/home/CityComparison'
import { CommunityGoal } from '@/pages/home/CommunityGoal'
import { GoalReached } from '@/pages/home/GoalReached'
import { HeroCanvas } from '@/pages/home/HeroCanvas'
import { NextSteps } from '@/pages/home/NextSteps'
import { SuburbSummary } from '@/pages/home/SuburbSummary'
import { WhyCanopy } from '@/pages/home/WhyCanopy'
import type { Suburb } from '@/types'

export function HomePage() {
  const [suburb, setSuburb] = useState<Suburb | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)

  const showSuburb = (next: Suburb) => {
    setSuburb(next)
    setQuery('')
    setError(null)

    // Wait a beat: GSAP pins the goal section right after render and shifts the page.
    const reduced = prefersReducedMotion()
    requestAnimationFrame(() =>
      setTimeout(
        () =>
          anchorRef.current!.scrollIntoView({
            behavior: reduced ? 'auto' : 'smooth',
            block: 'start',
          }),
        60,
      ),
    )
  }

  const locate = () => {
    setError(null)
    setLocating(true)

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        const match = suburbAt(coords.latitude, coords.longitude)
        if (match) return showSuburb(match)
        setError('We could not match your location to a suburb we cover yet. Try typing it above.')
      },
      () => {
        setLocating(false)
        setError('We could not read your location. Allow location access, or type your suburb above.')
      },
      { timeout: 8000 },
    )
  }

  const handleSearch = (event: FormEvent) => {
    event.preventDefault()
    const result = lookupSuburb(query)

    switch (result.kind) {
      case 'found':
        return showSuburb(result.suburb)
      case 'empty':
        return setError('Enter your suburb or postcode, for example Clayton or 3168.')
      case 'outside':
        return setError(
          `${result.query} is outside Greater Melbourne. This site covers the Greater Melbourne area only.`,
        )
      case 'unknown':
        return setError(
          `We could not match "${result.query}" to one of the ${SUBURB_NAME_COUNT} Melbourne suburbs. Try Clayton, Box Hill or 3150.`,
        )
    }
  }

  return (
    <div className="bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Home" collapsible={!!suburb} />

      <section className="relative w-full overflow-hidden">
        <HeroCanvas />
        <span
          aria-hidden="true"
          className="breathe pointer-events-none absolute -right-32 -top-40 z-30 h-[720px] w-[720px] rounded-full"
          style={{ background: 'radial-gradient(closest-side, var(--sun), transparent 72%)' }}
        />
        <div
          className="pointer-events-none absolute inset-0 z-40"
          style={{
            background:
              'linear-gradient(to bottom, rgba(247,244,237,0.72) 0%, rgba(247,244,237,0.15) 30%, rgba(247,244,237,0) 52%, rgba(247,244,237,0.55) 82%, var(--paper) 100%)',
          }}
        />

        <div className="relative z-50 flex min-h-[100dvh] flex-col items-center justify-center px-5 pb-[calc(6vh_-_37px)] pt-4 text-center">
          <h1 className="text-[13vw] font-semibold leading-[0.98] tracking-[-0.045em] sm:text-[8vw] md:text-[76px]">
            <span className="hero-anim hero-reveal block" style={{ animationDelay: '0.28s' }}>
              Shade is not
            </span>
            <span className="hero-anim hero-reveal block" style={{ animationDelay: '0.44s' }}>
              <span className="hl">evenly shared</span>
            </span>
          </h1>
          <p
            className="hero-anim hero-fade mt-7 max-w-[54ch] text-[17px] leading-relaxed text-[var(--ink-2)]"
            style={{ animationDelay: '0.7s' }}
          >
            Start with your own street. Canopy, heat and shade for your suburb, drawn from published
            Victorian Government data.
          </p>

          <div
            className="hero-anim hero-fade relative mt-9 w-full max-w-[540px]"
            style={{ animationDelay: '0.9s' }}
          >
            <label htmlFor="suburb" className="sr-only">
              Search your suburb or postcode
            </label>
            <form
              onSubmit={handleSearch}
              className="flex items-center gap-2 rounded-full border bg-[rgba(255,253,248,.86)] py-2 pl-5 pr-2 shadow-[var(--shadow-card)] backdrop-blur-md transition-colors focus-within:border-[var(--leaf-line)]"
              style={{ borderColor: error ? 'rgba(217,45,32,.5)' : 'var(--line)' }}
            >
              <Search size={18} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
              <input
                id="suburb"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  if (error) setError(null)
                }}
                placeholder="Your suburb or postcode"
                autoComplete="off"
                aria-invalid={!!error}
                aria-describedby={error ? 'suburb-error' : undefined}
                className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-[var(--ink-3)]"
              />
              <button
                type="submit"
                className="flex shrink-0 items-center gap-2 rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
              >
                Show me
                <ArrowRight size={16} strokeWidth={2} />
              </button>
            </form>

            {error && (
              <p
                id="suburb-error"
                role="alert"
                className="fade-up mx-auto mt-3.5 flex w-full max-w-[46ch] items-start gap-2 text-left text-[13.5px] leading-relaxed text-[var(--heat)]"
              >
                <CircleAlert size={15} strokeWidth={2} className="mt-[3px] shrink-0" />
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={locate}
              disabled={locating}
              className="mx-auto mt-5 flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)] px-5 py-2.5 text-[14px] text-[var(--ink-2)] shadow-[var(--shadow-card)] transition-colors enabled:hover:border-[var(--leaf-line)] enabled:hover:text-[var(--leaf)] disabled:opacity-60"
            >
              {locating ? (
                <Loader2 size={15} strokeWidth={1.75} className="motion-safe:animate-spin" />
              ) : (
                <Crosshair size={15} strokeWidth={1.75} />
              )}
              {locating ? 'Finding your suburb…' : 'Use My Location'}
            </button>
          </div>

        </div>
      </section>

      <div>
        {suburb && (
          <>
            <div ref={anchorRef} className="scroll-mt-[81px]" />
            <SuburbSummary suburb={suburb} onSwap={openHome} />
            <CityComparison suburb={suburb} />
            {suburb.canopy >= suburb.goal ? (
              <GoalReached suburb={suburb} />
            ) : (
              <CommunityGoal suburb={suburb} />
            )}
            <WhyCanopy />
            <NextSteps suburb={suburb} />
          </>
        )}
        <Footer />
      </div>
    </div>
  )
}
