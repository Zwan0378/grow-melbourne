import { Logo } from '@/components/layout/Logo'
import { DataLink } from '@/components/ui/DataLink'

const LABEL = 'text-[11.5px] font-medium uppercase tracking-[0.1em] text-[rgba(247,244,237,0.58)]'
const BODY = 'text-[12px] leading-relaxed text-[rgba(247,244,237,0.72)]'
const LINK =
  'underline decoration-[rgba(247,244,237,0.3)] underline-offset-4 transition-colors hover:text-[var(--paper)]'

export function Footer() {
  return (
    <footer className="bg-[#2b3830] px-5 py-12 md:px-14">
      <div className="mx-auto max-w-[1240px]">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <a href="#/" className="flex items-center gap-2.5">
            <Logo size={20} tone="#5cbd83" />
            <span className="font-display text-[18px] text-[var(--paper)]">Grow Melbourne</span>
          </a>
          <p className="max-w-[52ch] text-[12.5px] font-medium leading-relaxed text-[rgba(247,244,237,0.88)]">
            We acknowledge the Traditional Owners of the land across Greater Melbourne, including the
            Wurundjeri Woi-wurrung, Bunurong, Wadawurrung and Taungurung peoples, and pay respect to
            their Elders past and present.
          </p>
        </div>

        <div className="mt-8 grid gap-6 border-t border-[rgba(247,244,237,0.14)] pt-6 md:grid-cols-2 md:gap-14">
          <div>
            <p className={LABEL}>Data and licensing</p>
            <p className={`mt-2 ${BODY}`}>
              Canopy, tree height and heat figures come from the Victorian Department of Transport
              and Planning, Metropolitan Melbourne Urban Heat Islands and Urban Vegetation 2018,
              aggregated to Australian Bureau of Statistics Suburbs and Localities 2021. Both are
              reused under{' '}
              <a
                href="https://creativecommons.org/licenses/by/4.0/"
                target="_blank"
                rel="noreferrer"
                className={LINK}
              >
                CC BY 4.0
              </a>
              . Canopy targets are each council&rsquo;s published urban forest target or, where a council has
              no target covering all its land, the regional target from Living Melbourne 2019. Map data
              &copy;{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className={LINK}
              >
                OpenStreetMap
              </a>{' '}
              contributors.
            </p>
            <DataLink href="#/data" className={`mt-3 inline-block text-[12.5px] font-medium text-[var(--paper)] ${LINK}`}>
              How every figure is worked out
            </DataLink>
          </div>

          <div>
            <p className={LABEL}>Privacy and accuracy</p>
            <p className={`mt-2 ${BODY}`}>
              A report stores the location and the category only. No written comments are collected.
              No account, name, email address or phone number is collected at any point. Figures
              describe the capture years named above and are published for community use, not as a
              council record.
            </p>
          </div>
        </div>

        <p className={`mt-8 ${BODY}`}>
          &copy; 2026 Grow Melbourne, Team TP38. A student project for FIT5120 Industry Experience
          Studio Project, Monash University. Not affiliated with, or endorsed by, any council or
          government department.
        </p>
      </div>
    </footer>
  )
}
