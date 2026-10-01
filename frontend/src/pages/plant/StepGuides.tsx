import { useEffect, useRef, useState } from 'react'
import { Download, FileText, Info, X } from 'lucide-react'

import { DISCLAIMER, GUIDES } from '@/data/plantGuide'

const url = (file: string) => `${import.meta.env.BASE_URL}downloads/${file}`

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`

// size in bytes once a file is found, null when it is not there yet
type Found = Record<string, number | null>

export function StepGuides({ hidden }: { hidden: boolean }) {
  const [found, setFound] = useState<Found>({})
  const disclaimerRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    for (const guide of GUIDES) {
      fetch(url(guide.file), { method: 'HEAD', signal: controller.signal })
        .then((response) => {
          const pdf = response.ok && (response.headers.get('content-type') ?? '').includes('pdf')
          setFound((current) => ({
            ...current,
            [guide.file]: pdf ? Number(response.headers.get('content-length')) : null,
          }))
        })
        .catch(() => {
          if (!controller.signal.aborted) setFound((current) => ({ ...current, [guide.file]: null }))
        })
    }
    return () => controller.abort()
  }, [])

  return (
    <>
      <section hidden={hidden} className="space-y-4">
        <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">Short guides to keep or print.</p>
        <ul className="space-y-2.5">
          {GUIDES.map((guide) => {
            const bytes = found[guide.file]
            return (
              <li
                key={guide.file}
                className="flex gap-3 rounded-[18px] border border-[var(--line)] bg-[var(--card)] p-3.5"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--leaf-soft)] text-[var(--leaf)]">
                  <FileText size={20} strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold tracking-[-0.01em]">{guide.title}</p>
                  <p className="mt-0.5 text-[13px] text-[var(--ink-2)]">{guide.text}</p>
                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <span className="font-tech text-[12px] text-[var(--ink-3)]">
                      {bytes === null ? 'Coming soon' : bytes ? `PDF · ${megabytes(bytes)}` : 'PDF'}
                    </span>
                    {bytes !== null && bytes !== undefined && (
                      <a
                        href={url(guide.file)}
                        download
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[var(--leaf)] px-4 text-[14px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)]"
                      >
                        <Download size={15} strokeWidth={2} />
                        Download
                      </a>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>

        <button
          type="button"
          onClick={() => disclaimerRef.current!.showModal()}
          aria-haspopup="dialog"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-full pr-2 text-[13.5px] text-[var(--ink-2)] transition-colors hover:text-[var(--leaf)]"
        >
          <Info size={17} strokeWidth={1.9} />
          Disclaimer
        </button>
      </section>

      {/* a click on the backdrop lands on the dialog itself and closes it */}
      <dialog
        ref={disclaimerRef}
        aria-labelledby="plant-disclaimer-title"
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
        className="plant-disclaimer"
      >
        <div className="flex items-center gap-3 border-b border-[var(--line)] py-3 pl-5 pr-3.5">
          <h2 id="plant-disclaimer-title" className="flex-1 text-[19px] font-semibold tracking-[-0.02em]">
            Disclaimer
          </h2>
          <button
            type="button"
            onClick={() => disclaimerRef.current!.close()}
            aria-label="Close the disclaimer"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--line)] transition-colors hover:border-[var(--leaf-line)]"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>
        <div className="max-h-[calc(100dvh-140px)] space-y-3 overflow-y-auto overscroll-contain px-5 py-4 text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          {DISCLAIMER.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </dialog>
    </>
  )
}
