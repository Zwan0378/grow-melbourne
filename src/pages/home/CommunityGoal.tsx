import { SectionLabel } from '@/components/ui/SectionLabel'
import { DATA_NOTES } from '@/data/councils'
import { useCountUp } from '@/hooks/useCountUp'
import { useReveal } from '@/hooks/useReveal'
import { trackCardPointer, type StyleWithVars } from '@/utilities/motion'
import type { Suburb } from '@/types'

const RADIUS = 118

export function CommunityGoal({ suburb }: { suburb: Suburb }) {
  const council = suburb.council
  const { ref, state, shown } = useReveal()

  const circumference = 2 * Math.PI * RADIUS
  const todayShare = Math.min(1, suburb.canopy / suburb.goal)
  const projectedShare = Math.min(1, suburb.projected / suburb.goal)
  const canopy = useCountUp(suburb.canopy, shown)
  const projected = useCountUp(suburb.projected, shown)

  return (
    <section ref={ref} data-s={state} className="relative px-5 py-16 md:px-14 md:py-20">
      <div className="mx-auto max-w-[1240px]">
        <div
          className="card reveal relative overflow-hidden rounded-[var(--r-lg)] border border-[rgba(42,112,71,.2)] bg-[rgba(42,112,71,.05)] px-7 py-12 md:px-14 md:py-16"
          onMouseMove={trackCardPointer}
        >
          <span
            aria-hidden="true"
            className="breathe pointer-events-none absolute -right-40 -top-40 h-[620px] w-[620px] rounded-full"
            style={{
              background:
                'radial-gradient(closest-side, rgba(62,154,99,.22) 0%, rgba(62,154,99,.08) 46%, transparent 78%)',
            }}
          />

          <div className="relative grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="mx-auto">
              <svg
                width="300"
                height="300"
                viewBox="0 0 300 300"
                role="img"
                aria-label={`${suburb.name} is at ${suburb.canopy} per cent canopy against a community goal of ${suburb.goal} per cent`}
              >
                <circle
                  cx="150"
                  cy="150"
                  r={RADIUS}
                  fill="none"
                  stroke="rgba(38,52,40,.08)"
                  strokeWidth="20"
                />
                <circle
                  className="arc"
                  cx="150"
                  cy="150"
                  r={RADIUS}
                  fill="none"
                  stroke="rgba(62,154,99,.34)"
                  strokeWidth="20"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={shown ? circumference * (1 - projectedShare) : circumference}
                  transform="rotate(-90 150 150)"
                  style={{ transitionDelay: '.35s' }}
                />
                <circle
                  className="arc"
                  cx="150"
                  cy="150"
                  r={RADIUS}
                  fill="none"
                  stroke="var(--leaf)"
                  strokeWidth="20"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={shown ? circumference * (1 - todayShare) : circumference}
                  transform="rotate(-90 150 150)"
                />
                <text
                  x="150"
                  y="144"
                  textAnchor="middle"
                  fill="var(--ink)"
                  style={{ font: '600 54px Inter, sans-serif', letterSpacing: '-2.5px' }}
                >
                  {canopy}%
                </text>
                <text
                  x="150"
                  y="174"
                  textAnchor="middle"
                  fill="var(--ink-3)"
                  style={{ font: '400 13px Inter, sans-serif' }}
                >
                  today, goal {suburb.goal}%
                </text>
              </svg>
            </div>

            <div>
              <SectionLabel>The community goal</SectionLabel>
              <h2 className="mt-4 max-w-[18ch] text-4xl font-semibold leading-[1.06] tracking-[-0.04em] md:text-[48px]">
                <span className="line">
                  <span>The community</span>
                </span>
                <span className="line">
                  <span>
                    canopy <span className="hl">goal</span>.
                  </span>
                </span>
              </h2>
              <p className="reveal mt-5 max-w-[48ch] text-[16px] leading-relaxed text-[var(--ink-2)]">
                A {suburb.goal} per cent canopy target would mean lifting {suburb.name} by{' '}
                {(suburb.goal - suburb.canopy).toFixed(1)} points from where it sits today. Approved
                planting in the pipeline moves it part of the way, and community requests decide
                where the rest goes.
              </p>

              <dl className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-3">
                <GoalStat
                  i={0}
                  term="If approved work is completed"
                  value={`${projected}%`}
                  tone="var(--leaf)"
                  meta={`up ${(suburb.projected - suburb.canopy).toFixed(1)} points`}
                />
                <GoalStat
                  i={1}
                  term="Projects approved"
                  value={`${council.approvedProjects}`}
                  tone="var(--ink)"
                  meta="not yet in the ground"
                />
                <GoalStat
                  i={2}
                  term="Trees funded"
                  value={`${council.treesApproved}`}
                  tone="var(--ink)"
                  meta="across those projects"
                />
              </dl>

              <div className="reveal mt-9" style={{ transitionDelay: '260ms' }}>
                <div className="relative h-[14px] w-full rounded-full bg-[var(--sunk)]">
                  <span
                    className="barfill absolute inset-y-0 left-0"
                    style={
                      {
                        width: `${(suburb.projected / suburb.goal) * 100}%`,
                        background: 'rgba(62,154,99,.42)',
                        '--i': 1,
                      } as StyleWithVars
                    }
                  />
                  <span
                    className="barfill absolute inset-y-0 left-0"
                    style={{
                      width: `${(suburb.canopy / suburb.goal) * 100}%`,
                      background: 'var(--leaf)',
                    }}
                  />
                </div>
                <div className="mt-2.5 flex justify-between text-[12px] text-[var(--ink-3)]">
                  <span>0%</span>
                  <span>goal {suburb.goal}%</span>
                </div>
              </div>

              <p className="mt-6 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
                {DATA_NOTES.goal}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

interface GoalStatProps {
  term: string
  value: string
  meta: string
  tone: string
  i: number
}

function GoalStat({ term, value, meta, tone, i }: GoalStatProps) {
  return (
    <div className="rise" style={{ '--i': i } as StyleWithVars}>
      <dt className="text-[12.5px] leading-snug text-[var(--ink-3)]">{term}</dt>
      <dd
        className="mt-2 text-[32px] font-semibold leading-none tracking-[-0.04em] tabular-nums"
        style={{ color: tone }}
      >
        {value}
      </dd>
      <p className="mt-1.5 text-[12px] text-[var(--ink-3)]">{meta}</p>
    </div>
  )
}
