import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink, Play, Square } from 'lucide-react'

import { HOW_TO } from '@/data/plantGuide'
import type { PlantMethod } from '@/data/plantGuide'
import type { GardenSpace } from '@/types'

interface StepHowProps {
  hidden: boolean
  space: GardenSpace | null
  method: PlantMethod
  step: number
  onMethod: (method: PlantMethod) => void
  onStep: (step: number) => void
  onCouncil: (opener: HTMLElement) => void
}

const METHODS: readonly { id: PlantMethod; label: string }[] = [
  { id: 'ground', label: 'In the ground' },
  { id: 'pot', label: 'In a pot' },
]

// how long each step stays up when the walkthrough plays itself; nothing moves on the first step, so it is shorter
const PLAY_MS = 3000
const FIRST_MS = 1200

// one step at a time, acted out in the garden; the reader steps through or plays the lot once
export function StepHow({ hidden, space, method, step, onMethod, onStep, onCouncil }: StepHowProps) {
  const steps = HOW_TO[method]
  const current = steps[step]
  const last = step === steps.length - 1
  const [wantPlay, setPlaying] = useState(false)
  const [wasHidden, setWasHidden] = useState(hidden)
  // opening or closing the panel stops play, and play ends on the last step
  if (wasHidden !== hidden) {
    setWasHidden(hidden)
    setPlaying(false)
  }
  const playing = wantPlay && !last

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => onStep(step + 1), step === 0 ? FIRST_MS : PLAY_MS)
    return () => window.clearTimeout(timer)
  }, [playing, step, onStep])

  const go = (next: number) => {
    setPlaying(false)
    onStep(next)
  }

  return (
    <section className={hidden ? 'hidden' : 'flex min-h-full flex-col gap-3'}>
      <div role="group" aria-label="How you'll plant" className="grid grid-cols-2 gap-1 rounded-full border border-[var(--line)] bg-[var(--sunk)] p-1">
        {METHODS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={method === option.id}
            onClick={() => {
              setPlaying(false)
              onMethod(option.id)
            }}
            className={`min-h-[44px] rounded-full text-[15px] font-semibold transition-colors ${
              method === option.id
                ? 'bg-[var(--card)] text-[var(--ink)] shadow-[var(--shadow-card)]'
                : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div aria-live="polite" className="flex flex-1 flex-col justify-center gap-3 rounded-[22px] border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-5 py-6">
        <p className="font-tech text-[13px] uppercase tracking-[0.08em] text-[var(--ink-3)]">
          Step {step + 1} of {steps.length}
        </p>
        <h4 className="text-[28px] font-semibold leading-[1.05] tracking-[-0.03em]">{current.title}</h4>
        <p className="text-[16px] leading-snug text-[var(--ink)]">{current.text}</p>
        {current.link && (
          <a
            href={current.link.href}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex min-h-[44px] w-fit items-center gap-2 rounded-full bg-[var(--leaf)] px-5 text-[15px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)]"
          >
            {current.link.label}
            <ExternalLink size={16} strokeWidth={2} />
          </a>
        )}
        {current.source && <p className="text-[12.5px] text-[var(--ink-3)]">{current.source}</p>}
      </div>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => go(step - 1)} disabled={step === 0} aria-label="Previous step" className="plant-arrow">
          <ChevronLeft size={20} strokeWidth={2} />
        </button>
        <ol aria-label="Steps" className="flex flex-1 items-center justify-center gap-2">
          {steps.map((item, index) => (
            <li key={item.title}>
              <button
                type="button"
                onClick={() => go(index)}
                aria-label={`Step ${index + 1}: ${item.title}`}
                aria-current={index === step ? 'step' : undefined}
                className="plant-dot"
              />
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => {
            if (playing) return setPlaying(false)
            onStep(0)
            setPlaying(true)
          }}
          aria-pressed={playing}
          aria-label={playing ? 'Stop' : 'Play all the steps'}
          title={playing ? 'Stop' : 'Play all the steps'}
          className="plant-arrow"
        >
          {playing ? <Square size={15} strokeWidth={2} /> : <Play size={17} strokeWidth={2} />}
        </button>
        <button type="button" onClick={() => go(step + 1)} disabled={last} aria-label="Next step" className="plant-arrow is-next">
          <ChevronRight size={20} strokeWidth={2} />
        </button>
      </div>

      {space === 'pots' && (
        <div className="flex items-center gap-3 rounded-[14px] border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-3.5 py-2">
          <p className="flex-1 text-[14.5px] font-semibold leading-snug">Want a tree on your street too?</p>
          <button
            type="button"
            onClick={(event) => onCouncil(event.currentTarget)}
            className="min-h-[40px] shrink-0 rounded-full border border-[var(--leaf)] bg-[var(--card)] px-4 text-[14px] font-semibold text-[var(--leaf)] transition-colors hover:bg-[var(--leaf)] hover:text-[var(--on-leaf)]"
          >
            Ask your council
          </button>
        </div>
      )}
    </section>
  )
}
