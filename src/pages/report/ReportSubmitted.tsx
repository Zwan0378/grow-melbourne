// Success screen with the GM-#### reference the resident can keep.
// 提交成功页，显示居民可留存的 GM-#### 参考号。
import { Check } from 'lucide-react'

interface ReportSubmittedProps {
  reference: string
  suburb: string
  onAnother: () => void
}

export function ReportSubmitted({ reference, suburb, onAnother }: ReportSubmittedProps) {
  return (
    <section className="relative px-5 pb-24 pt-32 text-center md:px-14">
      <span
        aria-hidden="true"
        className="breathe pointer-events-none absolute inset-x-0 top-16 -z-0 mx-auto h-[460px] max-w-[820px]"
        style={{
          background:
            'radial-gradient(closest-side, rgba(62,154,99,.2) 0%, rgba(62,154,99,.07) 46%, transparent 78%)',
        }}
      />

      <div className="relative mx-auto max-w-[620px]">
        <span className="tick-in mx-auto grid h-[72px] w-[72px] place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
          <Check size={30} strokeWidth={2.5} />
        </span>

        <h1 className="mt-8 text-4xl font-semibold leading-[1.08] tracking-[-0.042em] md:text-[48px]">
          Your report <span className="hl">counts</span>.
        </h1>
        <p className="mx-auto mt-5 max-w-[48ch] text-[15.5px] leading-relaxed text-[var(--ink-2)]">
          Reports about the same place in {suburb} are grouped into one point on the map. Once a
          point has several reports behind it, anyone can print the petition it feeds and take it to
          the council.
        </p>

        <div className="mx-auto mt-8 inline-flex items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--card)] px-6 py-3">
          <span className="text-[13.5px] text-[var(--ink-3)]">Reference</span>
          <span className="font-tech text-[15px] text-[var(--ink)]">{reference}</span>
        </div>

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <a
            href="#/explore"
            className="rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.02]"
          >
            See it on the map
          </a>
          <button
            type="button"
            onClick={onAnother}
            className="rounded-full border border-[var(--line)] bg-[var(--card)] px-6 py-3 text-[15px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
          >
            Report another location
          </button>
        </div>
      </div>
    </section>
  )
}
