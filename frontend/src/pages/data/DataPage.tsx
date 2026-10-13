import { useEffect, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'

import { Footer } from '@/components/layout/Footer'
import { NavBar } from '@/components/layout/NavBar'
import { COUNCILS, METRO } from '@/data/councils'
import {
  CANOPY_STANDARD,
  CROWN_RANGE_M2,
  DATASETS,
  HEAT_ANALYSIS,
  HEAT_REPORT,
  LIVING_MELBOURNE,
  PUBLIC_LAND_TARGETS,
  SUBURB_BOUNDARIES,
  VEGETATION_2018,
  councilNote,
  coolerThan,
  measured,
  note,
  type Dataset,
} from '@/data/notes'
import { CROWN_M2, MEASURED_COUNT, PUBLIC_SHARE, THIS_YEAR, treesToPlant, yearsToGoal } from '@/data/suburbs'
import { suburbBySlug } from '@/library/search/suburbSearch'

interface DataPageProps {
  suburbSlug: string | null
  noteNumber: number | null
}

const EXAMPLE_SLUG = 'clayton'

const QUARTER = {
  Low: 'the coolest quarter',
  Moderate: 'the second quarter',
  High: 'the third quarter',
  'Very high': 'the hottest quarter',
} as const

// the long form of every numbered note on the home page, worked through for one suburb
export function DataPage({ suburbSlug, noteNumber }: DataPageProps) {
  const suburb = (suburbSlug && suburbBySlug(suburbSlug)) || suburbBySlug(EXAMPLE_SLUG)!
  const council = suburb.council
  const gap = Math.round((suburb.canopy - METRO.canopy) * 10) / 10
  const toGoal = Math.round((suburb.goal - suburb.canopy) * 10) / 10
  const years = yearsToGoal(council.goalYear)
  const publicOnly = PUBLIC_LAND_TARGETS[council.id]
  // whose figure the examples describe, capitalised to open a sentence
  const place = measured(suburb).replace(/^the/, 'The')
  // the count at the ends of the crown-size range, for the suburb on screen
  const range = (crown: number) => Math.round((suburb.treesNeeded! * CROWN_M2) / crown).toLocaleString()

  // the route's own scroll-to-top runs after this, so wait a frame
  useEffect(() => {
    if (!noteNumber) return
    const frame = requestAnimationFrame(() => document.getElementById(`note-${noteNumber}`)?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [noteNumber])

  return (
    <div className="bg-[var(--paper)] text-[var(--ink)]">
      <NavBar />

      <main className="mx-auto max-w-[760px] px-5 pb-24 pt-[120px] sm:pt-[150px]">
        <p className="label">Data and methods</p>
        <h1 className="mt-3.5 text-[clamp(38px,6.6vw,60px)] font-semibold leading-[1.02] tracking-[-0.04em] [text-wrap:balance]">
          Where every number <span className="hl">comes from.</span>
        </h1>

        <Section title="The datasets">
          <ul className="space-y-3">
            {DATASETS.map((dataset) => (
              <li key={dataset.href} className="rounded-[16px] border border-[var(--line)] bg-[var(--card)] px-5 py-4">
                <SourceLink dataset={dataset} />
                <p className="mt-1 text-[13.5px] text-[var(--ink-3)]">
                  {dataset.publisher}, {dataset.year}
                  {dataset.licence && ` · reused under ${dataset.licence}`}
                </p>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="The numbers, one by one">
          <div className="space-y-12">
            <Note n={1}>
              <Part label="What it is">
                The share of a suburb's land that sits under tree leaves. Only trees taller than 3 metres count;
                grass and shrubs do not.
              </Part>
              <Part label="Where it comes from">
                The Victorian Government mapped vegetation across Melbourne from aerial imagery captured in 2018
                (<SourceLink dataset={VEGETATION_2018} inline />). The map is cut into small blocks of land, and
                each block records how much of it is tree canopy.
              </Part>
              <Part label="How we work it out">
                We take every block inside the suburb boundary (<SourceLink dataset={SUBURB_BOUNDARIES} inline />),
                add up their canopy area, and divide by the suburb's land area. A block that straddles a boundary
                is split by area. Nine suburbs on the fringe of the mapping use only the built-up part the 2018
                survey covered.
                <Example>
                  {suburb.name}: {suburb.canopy}% of its land was under canopy in 2018.
                  {suburb.canopyLevel === 'council' &&
                    ` The 2018 mapping gives no separate figure for ${suburb.name}, so this is the figure for the whole City of ${council.name}.`}
                </Example>
              </Part>
              <Part label="Keep in mind">
                It is a single picture from 2018. Trees planted or removed since then are not in it. Some small
                suburbs have no figure of their own and show their council's figure instead, marked "council figure"
                on the card.
              </Part>
            </Note>

            <Note n={2}>
              <Part label="What it is">
                How hot a suburb's surfaces were on a summer day in 2018, compared with the other Melbourne suburbs.
                It describes roofs, roads and ground, not the air temperature you would feel.
              </Part>
              <Part label="Where it comes from">
                The same 2018 dataset records, for each block of land, how much hotter its surface was than
                nearby non-urban, vegetated land (<SourceLink dataset={VEGETATION_2018} inline />). The heat comes
                from cloud-free Landsat 8 satellite images of the 2017–18 summer, taken at about 9:50 in the
                morning (<SourceLink dataset={HEAT_REPORT} inline />, p.7).
              </Part>
              <Part label="How we work it out">
                We average the blocks inside each suburb, weighted by area, then line up all {MEASURED_COUNT}{' '}
                suburbs with their own figure from coolest to hottest. The four bands on the card are the four
                quarters of that line: Low is the coolest quarter, Very high the hottest.
                <Example>
                  {place} was cooler than {coolerThan(suburb)}% of the {MEASURED_COUNT} suburbs, which puts it in{' '}
                  {QUARTER[suburb.band]}: {suburb.band}.{councilNote(suburb)}
                </Example>
              </Part>
              <Part label="Why no degrees">
                The underlying number is a surface-temperature difference from one day, not a forecast or an
                average summer. Shown as degrees it reads like a weather figure, which it is not, so we show the
                ranking instead.
              </Part>
              <Part label="Trees and heat">
                The Victorian Government's analysis of the same 2018 data found tree canopy to be the kind of
                vegetation most strongly linked to cooler surfaces, with grass and shrubs having a smaller effect
                (<SourceLink dataset={HEAT_ANALYSIS} inline />; <SourceLink dataset={HEAT_REPORT} inline />, p.4
                and p.10). The link is moderate, not exact: more canopy went with cooler surfaces, but canopy alone
                explains well under half of the difference between places. We do not predict how much a particular
                street would cool; the only city-wide heat data is from one summer in 2018.
              </Part>
            </Note>

            <Note n={3}>
              <Part label="What it is">
                The share of a suburb's land under trees taller than 15 metres, the tallest group in the 2018
                mapping.
              </Part>
              <Part label="Where it comes from">
                The 2018 vegetation map sorts trees into height groups (<SourceLink dataset={VEGETATION_2018} inline />
                ). This figure uses the tallest group only.
              </Part>
              <Part label="How we work it out">
                The same way as tree canopy: the blocks inside the suburb boundary, added up and divided by the
                suburb's area.
                <Example>
                  {place}: {suburb.tall}% of its land was under trees taller than 15 metres in 2018.
                  {councilNote(suburb)}
                </Example>
              </Part>
              <Part label="Keep in mind">
                Tall trees take decades to grow, so this figure changes slowly and mostly reflects what was planted
                long ago.
              </Part>
            </Note>

            <Note n={4}>
              <Part label="What it is">
                The tree canopy of metropolitan Melbourne as a whole: {METRO.canopy}% in 2018.
              </Part>
              <Part label="How we work it out">
                Within the {COUNCILS.length} metropolitan councils, we add up the canopy area of every block the
                2018 mapping covers and divide by the land area of those blocks. Because it is weighted by area, a
                large council counts for more than a small one. It is not the average of the suburb figures.
                <Example>
                  {suburb.name} at {suburb.canopy}% is {Math.abs(gap).toFixed(1)} percentage points{' '}
                  {gap < 0 ? 'below' : 'above'} the Melbourne average of {METRO.canopy}%. A percentage point is the
                  plain difference between two percentages: {suburb.canopy} minus {METRO.canopy}.
                </Example>
              </Part>
              <Part label="Why it differs from the published figure">
                <SourceLink dataset={LIVING_MELBOURNE} inline /> reports 15.3% for the same region, from different
                imagery and a different method. We use the 2018 Victorian Government map so that the suburb, the
                council and the city all come from one measurement and can be compared fairly.
              </Part>
              <Part label="Why compare with the whole city">
                Living Melbourne set its canopy targets at the scale of the whole metropolitan area, so the city
                average is the yardstick those targets are measured against. It does mix leafy hills with new
                estates, so a suburb that sits below it is not necessarily unusual for its part of town.
              </Part>
            </Note>

            <Note n={5}>
              <Part label="What it is">
                Where a suburb's canopy figure sits among the {MEASURED_COUNT} Melbourne suburbs that have their own
                2018 figure. Number 1 has the most canopy.
              </Part>
              <Part label="How we work it out">
                We sort those suburbs by canopy, highest first. Suburbs that share a name are counted once, and
                suburbs showing a council figure are not ranked on it.
                <Example>
                  {suburb.canopyLevel === 'suburb'
                    ? `${suburb.name} is number ${suburb.rank} of ${MEASURED_COUNT}.`
                    : `${suburb.name} shows the City of ${council.name} figure, so it is not ranked.`}
                </Example>
              </Part>
            </Note>

            <Note n={6}>
              <Part label="What it is">
                The canopy target the home page measures a suburb against. It is the council's target, applied to
                the suburb.
              </Part>
              <Part label="Where it comes from">
                {council.goalBasis === 'council'
                  ? `The City of ${council.name} publishes its own target for the whole municipality: ${council.goal}% canopy by ${council.goalYear}.`
                  : publicOnly
                    ? `The City of ${council.name}'s own ${publicOnly.goal}% target covers public land only, which cannot be compared with canopy over a whole suburb, so we use the target Living Melbourne set for the ${council.region.toLowerCase()} region in 2019: ${council.goal}% canopy by ${council.goalYear}, for public and private land together.`
                    : `The City of ${council.name} has not published a canopy target of its own, so we use the target Living Melbourne set for the ${council.region.toLowerCase()} region in 2019: ${council.goal}% canopy by ${council.goalYear}, for public and private land together.`}{' '}
                <a
                  href={council.goalBasis === 'council' ? council.goalSource : LIVING_MELBOURNE.href}
                  target="_blank"
                  rel="noreferrer"
                  className={LINK}
                >
                  {council.goalBasis === 'council'
                    ? `City of ${council.name} urban forest strategy`
                    : `${LIVING_MELBOURNE.title}, Table 2, p.50`}
                  <ExternalLink size={12} strokeWidth={2} className="ml-1 inline-block align-[-1px]" />
                </a>
                {publicOnly && (
                  <>
                    {' '}
                    <a href={publicOnly.href} target="_blank" rel="noreferrer" className={LINK}>
                      City of {council.name} urban forest strategy
                      <ExternalLink size={12} strokeWidth={2} className="ml-1 inline-block align-[-1px]" />
                    </a>
                  </>
                )}
              </Part>
              <Part label="Keep in mind">
                Each council set its target against its own canopy measurement, which is not the 2018 state mapping
                we use, so the gap shown here is measured on a different ruler from the one the council uses. Two
                targets are set as increases on an earlier figure and rounded here: Yarra (25% more than 2014, about
                21%) and Whittlesea (20% more than its baseline, about 23%).
              </Part>
            </Note>

            <Note n={7}>
              <Part label="What it is">
                A rough count of the trees to plant on streets and in parks to lift a suburb from its 2018 canopy
                to its target.
              </Part>
              <Part label="How we work it out">
                The canopy still needed, as a share of the suburb, times the suburb's land area, gives the extra
                canopy area. Living Melbourne plans for up to {PUBLIC_SHARE * 100}% of new canopy to go on public
                land, with the rest on private land (<SourceLink dataset={LIVING_MELBOURNE} inline />, p.51), so we
                take {PUBLIC_SHARE * 100}% of that area and divide it by {CROWN_M2} square metres, the crown of one
                mature tree.
                <Example>
                  trees = (target − today) × area × {PUBLIC_SHARE} ÷ {CROWN_M2} m²
                  <br />
                  {suburb.areaKm2 === null
                    ? `${suburb.name}: the 2018 mapping has no usable figure for the suburb itself, so no count is shown.`
                    : `${suburb.name}: (${suburb.goal}% − ${suburb.canopy}%) × ${suburb.areaKm2} km² × ${PUBLIC_SHARE} ÷ ${CROWN_M2} m² = ${treesToPlant(suburb.canopy, suburb.goal, suburb.areaKm2).toLocaleString()} trees (${toGoal.toFixed(1)} percentage points of canopy to add).`}
                </Example>
              </Part>
              <Part label="The assumptions">
                {CROWN_M2} square metres per tree is an assumption, not a measurement: it is a crown about 8 metres
                across, in the middle of the 6 to 12 metres that Victorian council standards call an average
                canopy tree (<SourceLink dataset={CANOPY_STANDARD} inline />, p.5). Crowns of {CROWN_RANGE_M2[0]} to{' '}
                {CROWN_RANGE_M2[1]} square metres, about 6 to 10 metres across, are all common
                {suburb.treesNeeded === null
                  ? '.'
                  : `, and at that range ${suburb.name} would need roughly ${range(CROWN_RANGE_M2[1])} to ${range(CROWN_RANGE_M2[0])} trees.`}
              </Part>
              <Part label="Keep in mind">
                The count ignores the years a sapling takes to reach full size, trees that die or are removed, and
                canopy lost to development. Suburbs without a usable figure of their own show no count at all.
                Treat it as a sense of scale, not a planting plan.
              </Part>
            </Note>

            <Note n={8}>
              <Part label="What it is">
                The number of trees a year that would close the gap by the target year if planting were spread
                evenly.
              </Part>
              <Part label="How we work it out">
                The trees needed, divided by the years left from this year to the council's target year.
                <Example>
                  {suburb.treesNeeded === null
                    ? `${suburb.name} has no tree count, so no pace either.`
                    : `${suburb.treesNeeded.toLocaleString()} trees ÷ (${council.goalYear} − ${THIS_YEAR}) = ${years} ${years === 1 ? 'year' : 'years'} → about ${suburb.perYear!.toLocaleString()} trees a year`}
                </Example>
                The one, five and ten year milestones on the home page simply multiply this figure.
              </Part>
              <Part label="Keep in mind">
                This is an even spread, not how fast the council actually plants. Councils publish their own
                planting programs, which may be faster, slower or weighted towards certain years, and the count
                still ignores growing time and tree losses.
              </Part>
            </Note>
          </div>
        </Section>

        <Section title="Words we use">
          <dl className="space-y-4">
            <Term word="Tree canopy">
              The area covered by the leaves and branches of trees when seen from above, as a share of the land.
            </Term>
            <Term word="Percentage point">
              The plain difference between two percentages. Going from 10% to 12% is 2 percentage points, even
              though 12 is 20% more than 10.
            </Term>
            <Term word="Surface heat">
              How hot the ground, roofs and roads are, as seen by a thermal camera. It is usually higher than the
              air temperature on a hot day and is what the 2018 heat map measured.
            </Term>
            <Term word="Weighted by area">
              When combining blocks of land into one figure, each block counts in proportion to its size, so a
              large park matters more than a small one.
            </Term>
            <Term word="Council figure">
              Shown when the 2018 mapping has no separate figure for a suburb. It is the figure for the whole
              municipality, so the suburb itself may be greener or barer.
            </Term>
          </dl>
        </Section>

        <Section title="Limits of these figures">
          <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">
            Every canopy and heat figure on this site is a snapshot from 2018, the most recent city-wide mapping
            available, and the heat picture is from one summer morning. The suburb boundaries are the 2021 ABS
            boundaries, which do not always match the names on street signs. Targets belong to councils, were set
            against their own measurements, and may be revised. Tree counts rest on the assumptions in note 7. The
            figures are published for community use and are not a council record.
          </p>
        </Section>
      </main>

      <Footer />
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.03em]">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  )
}

function Note({ n, children }: { n: number; children: ReactNode }) {
  return (
    <article id={`note-${n}`} className="scroll-mt-[96px]">
      <h3 className="flex items-baseline gap-3 text-[21px] font-semibold tracking-[-0.02em]">
        <span className="font-tech text-[15px] font-medium text-[var(--leaf)]">[{n}]</span>
        {note(n).title}
      </h3>
      <div className="mt-3 space-y-4">{children}</div>
    </article>
  )
}

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="label">{label}</p>
      <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--ink-2)]">{children}</p>
    </div>
  )
}

function Example({ children }: { children: ReactNode }) {
  return (
    <span className="mt-2.5 block rounded-[14px] bg-[var(--sunk)] px-4 py-3 text-[14px] leading-relaxed text-[var(--ink)]">
      {children}
    </span>
  )
}

function Term({ word, children }: { word: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[15px] font-semibold">{word}</dt>
      <dd className="mt-1 text-[14.5px] leading-relaxed text-[var(--ink-2)]">{children}</dd>
    </div>
  )
}

const LINK = 'text-[var(--leaf)] underline decoration-[var(--leaf-line)] underline-offset-4 hover:decoration-[var(--leaf)]'

function SourceLink({ dataset, inline = false }: { dataset: Dataset; inline?: boolean }) {
  return (
    <a href={dataset.href} target="_blank" rel="noreferrer" className={`${LINK} ${inline ? '' : 'text-[15px] font-medium'}`}>
      {dataset.title}
      <ExternalLink size={12} strokeWidth={2} className="ml-1 inline-block align-[-1px]" />
    </a>
  )
}
