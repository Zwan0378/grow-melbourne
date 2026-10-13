import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollToPlugin } from 'gsap/ScrollToPlugin'
import { CircleAlert, Crosshair, Loader2 } from 'lucide-react'

import { Footer } from '@/components/layout/Footer'
import { NavBar } from '@/components/layout/NavBar'
import { SearchBox } from '@/components/ui/SearchBox'
import { useHomeMotion } from '@/hooks/useHomeMotion'
import { SUBURB_NAME_COUNT } from '@/data/suburbs'
import { prefersReducedMotion } from '@/library/animation'
import { lookupSuburb, suburbAt, suggestSuburbs } from '@/library/search/suburbSearch'
import { CityComparison } from '@/pages/home/CityComparison'
import { CommunityGoal } from '@/pages/home/CommunityGoal'
import { GoalReached } from '@/pages/home/GoalReached'
import { Hero } from '@/pages/home/Hero'
import { NextSteps } from '@/pages/home/NextSteps'
import { SuburbSummary } from '@/pages/home/SuburbSummary'
import { WhyCanopy } from '@/pages/home/WhyCanopy'
import type { Suburb } from '@/types'

gsap.registerPlugin(ScrollToPlugin)

export function HomePage() {
  const [suburb, setSuburb] = useState<Suburb | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)
  const locationRequest = useRef(0)

  useEffect(() => () => { locationRequest.current++ }, [])

  const showSuburb = (next: Suburb) => {
    if (suburb) anchorRef.current!.scrollIntoView({ block: 'start' })
    setSuburb(next)
    setError(null)

    const duration = prefersReducedMotion() ? 0 : 0.9
    requestAnimationFrame(() =>
      setTimeout(
        () => gsap.to(window, { scrollTo: { y: anchorRef.current!, offsetY: 81 }, duration, ease: 'power2.inOut' }),
        60,
      ),
    )
  }

  const locate = () => {
    const request = ++locationRequest.current
    setError(null)
    setLocating(true)

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request !== locationRequest.current) return
        setLocating(false)
        const match = suburbAt(coords.latitude, coords.longitude)
        if (match) return showSuburb(match)
        setError('We could not match your location to a suburb we cover yet. Try typing it above.')
      },
      () => {
        if (request !== locationRequest.current) return
        setLocating(false)
        setError('We could not read your location. Allow location access, or type your suburb above.')
      },
      { timeout: 8000 },
    )
  }

  const search = (query: string): string | null => {
    locationRequest.current++
    setLocating(false)
    const result = lookupSuburb(query)

    switch (result.kind) {
      case 'found':
        showSuburb(result.suburb)
        return null
      case 'empty':
        return 'Enter your suburb or postcode, for example Clayton or 3168.'
      case 'outside':
        return `${result.query} is outside Greater Melbourne. This site covers the Greater Melbourne area only.`
      case 'unknown':
        return `We could not match "${result.query}" to one of the ${SUBURB_NAME_COUNT} Melbourne suburbs. Try Clayton, Box Hill or 3150.`
    }
  }

  return (
    <div className="bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Home" collapsible={!!suburb} />

      <section className="relative w-full overflow-hidden">
        <Hero />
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
          {/* a soft pool of paper behind the copy keeps it readable when trees grow under it */}
          <span aria-hidden="true" className="hero-glow" />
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
            <SearchBox
              placeholder="Your suburb or postcode"
              action="Show me"
              invalid={!!error}
              suggest={suggestSuburbs}
              onSearch={(query) => setError(search(query))}
              onChange={() => setError(null)}
            />

            {error && (
              <p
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

      {suburb && (
        <>
          <div ref={anchorRef} className="scroll-mt-[81px]" />
          <SuburbStory key={suburb.name} suburb={suburb} onSwap={search} />
        </>
      )}
      <Footer />
    </div>
  )
}

function SuburbStory({ suburb, onSwap }: { suburb: Suburb; onSwap: (query: string) => string | null }) {
  const ref = useHomeMotion()

  return (
    <div ref={ref}>
      <SuburbSummary suburb={suburb} onSwap={onSwap} />
      <CityComparison suburb={suburb} />
      {suburb.canopy >= suburb.goal ? <GoalReached suburb={suburb} /> : <CommunityGoal suburb={suburb} />}
      <WhyCanopy />
      <NextSteps suburb={suburb} />
    </div>
  )
}
