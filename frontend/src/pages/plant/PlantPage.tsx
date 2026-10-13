import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Sprout, X } from 'lucide-react'

import { NavBar } from '@/components/layout/NavBar'
import { HOW_TO, MONTHS, STEPS, stageOf } from '@/data/plantGuide'
import type { PlantMethod, PlantStep } from '@/data/plantGuide'
import { createGarden } from '@/library/garden/garden'
import type { Garden, GardenTarget, GardenView } from '@/library/garden/garden'
import { daysSince, formOf, soilOf } from '@/library/planted'
import type { Planted } from '@/library/planted'
import { GardenChips, StepNumber } from '@/pages/plant/GardenChips'
import { StepGuides } from '@/pages/plant/StepGuides'
import { StepHow } from '@/pages/plant/StepHow'
import { StepList } from '@/pages/plant/StepList'
import { StepWhat } from '@/pages/plant/StepWhat'
import { StepWhen } from '@/pages/plant/StepWhen'
import { usePlanted } from '@/pages/plant/usePlanted'
import { useLocalClock } from '@/pages/plant/useLocalClock'
import { usePlantLink } from '@/pages/plant/usePlantLink'
import type { GardenSpace, PlantSuggestion } from '@/types'

const NOW = new Date().getMonth() + 1
// below the lg breakpoint the panel is a bottom sheet; on phones the step list sits at the bottom too
const SHEET = '(max-width: 1023px)'
const PHONE = '(max-width: 767px)'
// the list starts open wherever it still leaves the garden enough room
const ROOMY = '(min-width: 768px) and (min-height: 560px), (min-height: 800px)'
// the nav bar covers this much of the top of the stage
const NAV_BOTTOM = 92
// space kept between the garden's subject and the side panels
const SIDE_GAP = 40

const PANEL: Record<PlantStep, { title: string; next: string; go: PlantStep | null }> = {
  what: { title: 'What to plant', next: 'Next: When to plant', go: 'when' },
  when: { title: 'When to plant', next: 'Next: How to plant', go: 'how' },
  how: { title: 'How to plant', next: 'Go to what I planted', go: null },
  council: { title: 'Ask for a street tree', next: 'Back to the garden', go: null },
  guide: { title: 'Planting guides', next: 'Back to the garden', go: null },
}

const isSpace = (target: GardenTarget): target is GardenSpace => target === 'bed' || target === 'plot' || target === 'pots'

export function PlantPage() {
  const stageRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const skyRef = useRef<HTMLCanvasElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const gardenRef = useRef<Garden | null>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const touched = useRef(false)
  const planting = useRef(new Set<string>())
  const latest = useRef<(target: GardenTarget) => void>(() => {})

  const [labels] = useState(() => new Map<GardenTarget, HTMLElement>())
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [progress, setProgress] = useState(0)
  const [hover, setHover] = useState<GardenTarget | null>(null)
  const [step, setStep] = useState<PlantStep>('what')
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState(false)
  const [space, setSpace] = useState<GardenSpace | null>(null)
  const [picked, setPicked] = useState<PlantMethod>('ground')
  const [howStep, setHowStep] = useState(0)
  const [month, setMonth] = useState(NOW)
  const [listOpen, setListOpen] = useState(() => window.matchMedia(ROOMY).matches)
  const [nudge, setNudge] = useState(0)
  // goes up with each plant put in, so the I planted card can pop its count
  const [bump, setBump] = useState(0)
  // the plants the reader has put in; the current one stands in the garden
  const { records, current, add, error, refresh } = usePlanted()
  const now = useLocalClock()
  const retryLink = usePlantLink(add)

  // the pot has fewer steps, so a change of method can land past its end
  const stepAt = Math.min(howStep, HOW_TO[picked].length - 1)
  const view: GardenView | null = !open
    ? null
    : step === 'how'
      ? picked === 'pot' ? 'how-pot' : 'how-ground'
      : step === 'what' && space
        ? `what-${space}`
        : step
  const panel = PANEL[step]
  const numbered = STEPS.find((s) => s.id === step)

  // the walkthrough starts over whenever its panel is left
  const hide = () => {
    setOpen(false)
    setHowStep(0)
  }

  const show = (next: PlantStep, opener: HTMLElement | null) => {
    touched.current = true
    if (open && step === next) return hide()
    openerRef.current = opener
    setStep(next)
    setOpen(true)
    // the space chosen in step 1 picks the method, and the reader can still switch
    if (next === 'how' && space) setPicked(space === 'pots' ? 'pot' : 'ground')
    if (next !== 'how') setHowStep(0)
    bodyRef.current!.scrollTop = 0
  }

  const chooseSpace = (next: GardenSpace | null, fromGarden: boolean) => {
    setSpace(next)
    if (fromGarden && next) document.getElementById(`plant-space-${next}`)!.focus({ preventScroll: true })
  }

  const plantIt = async (plant: PlantSuggestion) => {
    if (planting.current.has(plant.id)) return
    planting.current.add(plant.id)
    const record: Planted = {
      id: plant.id,
      name: plant.commonName,
      scientificName: plant.scientificName,
      form: formOf(plant, space === 'pots'),
      planted: new Date().toISOString(),
      soil: soilOf(plant),
      watered: [],
    }
    try {
      if (await add([record])) setBump((value) => value + 1)
    } finally {
      planting.current.delete(plant.id)
    }
  }

  const hoverUI = (target: GardenTarget | null) => {
    if (target) touched.current = true
    gardenRef.current?.setHover(target)
  }

  useEffect(() => {
    latest.current = (target) => (isSpace(target) ? chooseSpace(target, true) : show(target, null))
  })

  useEffect(() => {
    const garden = createGarden(stageRef.current!, canvasRef.current!, skyRef.current!, {
      onProgress: (share) => setProgress(Math.min(1, share)),
      onReady: () => setPhase('ready'),
      onFail: () => setPhase('failed'),
      onHover: setHover,
      onPick: (target) => latest.current(target),
    })
    garden.setLabels(labels)
    gardenRef.current = garden
    return () => {
      garden.dispose()
      gardenRef.current = null
    }
  }, [labels])

  // the camera moves to the open step and keeps it clear of the nav bar, the step list and the panel
  useEffect(() => {
    const panel = panelRef.current!
    const list = listRef.current!
    const sheet = window.matchMedia(SHEET)
    const phone = window.matchMedia(PHONE)
    const sync = () => {
      const wide = !sheet.matches
      // the open list sits top left except on phones, and the bottom sheet hides it below the lg breakpoint
      const listLeft = listOpen && !phone.matches && (wide || !view)
      gardenRef.current?.setView(view, {
        top: NAV_BOTTOM,
        left: listLeft ? list.offsetLeft + list.offsetWidth + SIDE_GAP : 0,
        right: wide && view ? panel.offsetWidth + SIDE_GAP : 0,
        bottom: view && !wide ? panel.offsetHeight : !view && phone.matches ? list.offsetHeight + 12 : 0,
      })
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(panel)
    observer.observe(list)
    return () => observer.disconnect()
  }, [view, listOpen])

  useEffect(() => gardenRef.current?.setZones(open && step === 'what'), [open, step])
  // the garden acts out the open step of the walkthrough
  useEffect(() => gardenRef.current?.setHow(view === 'how-ground' || view === 'how-pot' ? { method: picked, step: stepAt } : null), [view, picked, stepAt])
  // the chosen month stays on the garden after the panel closes
  useEffect(() => gardenRef.current?.setMonth(month), [month])
  useEffect(() => gardenRef.current?.setSpace(space), [space])
  // the current plant stands in the garden at the size its age has reached
  useEffect(() => gardenRef.current?.setPlanted(current ? { form: current.form, stage: stageOf(daysSince(current.planted, now)) } : null), [current, now])

  // focus moves to the panel title, and back to whatever opened the panel once it closes
  useEffect(() => {
    if (open) titleRef.current!.focus({ preventScroll: true })
    else openerRef.current?.focus({ preventScroll: true })
  }, [open, step])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      // an open suggestion list or the disclaimer takes the first Escape
      if (
        event.key === 'Escape' &&
        (event.target as Element).getAttribute('aria-expanded') !== 'true' &&
        !document.querySelector('dialog[open]')
      )
        hide()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  // first visit: step 1 pulses again if nothing has been touched after a while
  useEffect(() => {
    const touch = () => {
      touched.current = true
    }
    document.addEventListener('pointerdown', touch)
    document.addEventListener('keydown', touch)
    return () => {
      document.removeEventListener('pointerdown', touch)
      document.removeEventListener('keydown', touch)
    }
  }, [])

  useEffect(() => {
    if (phase !== 'ready') return
    const timer = window.setTimeout(() => {
      if (!touched.current) setNudge((count) => count + 1)
    }, 8000)
    return () => window.clearTimeout(timer)
  }, [phase])

  return (
    <div className="relative h-[100dvh] overflow-clip bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Plant At Home" />
      {error && <div role="alert" className="absolute inset-x-4 top-24 z-50 rounded-xl bg-[var(--card)] p-4 text-[14px] shadow-lg">{error} <button type="button" onClick={() => { refresh(); retryLink() }} className="underline">Retry</button></div>}
      <h1 className="sr-only">Plant At Home</h1>

      <section
        ref={stageRef}
        aria-label="Garden"
        className="absolute inset-0 overflow-clip"
        style={{ background: 'radial-gradient(120% 90% at 55% 45%, #f5f2ea, #e9e5da)' }}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block h-full w-full" />

        <GardenChips
          labels={labels}
          ready={phase === 'ready'}
          open={open ? step : null}
          space={space}
          hover={hover}
          nudge={nudge}
          onOpen={show}
          onSpace={(next) => chooseSpace(next, false)}
          onHover={hoverUI}
        />

        {phase === 'loading' && (
          <div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-3 text-[13px] text-[var(--ink-3)]">
            <p>Loading the garden…</p>
            {progress > 0 && (
              <span className="block h-1 w-40 overflow-hidden rounded-full bg-[var(--sunk)]">
                <span className="block h-full rounded-full bg-[var(--leaf)]" style={{ width: `${progress * 100}%` }} />
              </span>
            )}
          </div>
        )}

        {phase === 'failed' && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-1.5 px-6 text-center text-[15px] text-[var(--ink-2)]">
            <p className="font-semibold text-[var(--ink)]">The 3D garden can't load on this device.</p>
            <p>You can still go through the three steps.</p>
          </div>
        )}

        {open && step === 'when' && phase === 'ready' && (
          <p className="fade-up absolute left-6 top-[101px] rounded-full border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 font-tech text-[12px] text-[var(--ink-2)] shadow-[var(--shadow-card)] max-md:left-4 max-md:top-[86px] lg:bottom-[76px] lg:top-auto">
            {MONTHS[month - 1]} light
          </p>
        )}

        {/* remounting on each bump replays the pop, and the first render stays still */}
        <a key={bump} href="#/plant/mine" className={`planted-entry ${bump ? 'is-bumped' : ''}`}>
          <span className="garden-chip-icon">
            <Sprout size={16} strokeWidth={2} />
          </span>
          <span className="flex-1 text-[15px] font-semibold">I planted</span>
          {records.length > 0 && <span className="planted-count">{records.length}</span>}
          <ChevronRight size={18} strokeWidth={2} className="shrink-0 text-[var(--ink-3)]" />
        </a>
      </section>

      <StepList
        ref={listRef}
        count={records.length}
        expanded={listOpen}
        open={open ? step : null}
        onToggle={() => setListOpen((value) => !value)}
        onOpen={show}
      />

      {open && <div className="fixed inset-0 z-[880] bg-[rgb(31_42_34/30%)] lg:hidden" onClick={hide} />}

      {/* the birds fly over the garden and its chips, under the step list and the nav bar */}
      <canvas ref={skyRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[450] block h-full w-full" />

      <aside
        ref={panelRef}
        aria-labelledby="plant-panel-title"
        inert={!open}
        className={`plant-panel ${open ? 'is-open' : ''}`}
      >
        <div className="flex items-center gap-3 border-b border-[var(--line)] py-3 pl-4 pr-3.5">
          {numbered && <StepNumber num={numbered.num} />}
          <h2
            ref={titleRef}
            id="plant-panel-title"
            tabIndex={-1}
            className="flex-1 text-[20px] font-semibold tracking-[-0.02em] outline-none"
          >
            {panel.title}
          </h2>
          <button type="button" onClick={hide} aria-label="Close and go back to the garden" className="plant-close">
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          <StepWhat
            hidden={step !== 'what'}
            space={space}
            hoverSpace={hover && isSpace(hover) ? hover : null}
            onSpace={(next) => chooseSpace(next, false)}
            onHoverSpace={hoverUI}
            onFound={() => {
              setFound(true)
              gardenRef.current?.growSeedling()
            }}
            onPlanted={plantIt}
            planted={(plant) => records.some((r) => r.id === plant.id)}
          />
          <StepWhen hidden={step !== 'when'} month={month} now={NOW} garden={phase !== 'failed'} onMonth={setMonth} />
          <StepHow
            hidden={!open || step !== 'how'}
            space={space}
            method={picked}
            step={stepAt}
            onMethod={(method) => {
              // the other method starts from its first step
              setPicked(method)
              setHowStep(0)
            }}
            onStep={setHowStep}
            onCouncil={(opener) => show('council', opener)}
          />
          <section hidden={step !== 'council'} className="space-y-4">
            <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
              Trees on nature strips are planted and looked after by your council. You can ask for one through the
              council's own channel.
            </p>
            <a
              href="#/councils"
              className="flex min-h-[48px] items-center justify-center rounded-full bg-[var(--leaf)] px-6 text-[15px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)]"
            >
              Open the Councils page
            </a>
          </section>
          <StepGuides hidden={step !== 'guide'} />
        </div>

        <div className="border-t border-[var(--line)] px-3.5 pb-3.5 pt-3">
          {step === 'how' ? (
            <a
              href="#/plant/mine"
              className="grid min-h-[48px] w-full place-items-center rounded-full border border-[var(--leaf)] bg-[var(--leaf)] text-[15px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)]"
            >
              {panel.next}
            </a>
          ) : (
            <button
              type="button"
              onClick={() => (panel.go ? show(panel.go, openerRef.current) : hide())}
              className={`min-h-[48px] w-full rounded-full border text-[15px] font-semibold transition-colors ${
                step !== 'what' || found
                  ? 'border-[var(--leaf)] bg-[var(--leaf)] text-[var(--on-leaf)] hover:bg-[var(--leaf-bright)]'
                  : 'border-[var(--leaf-line)] bg-[var(--card)] text-[var(--leaf)] hover:border-[var(--leaf)]'
              }`}
            >
              {panel.next}
            </button>
          )}
        </div>
      </aside>
    </div>
  )
}
