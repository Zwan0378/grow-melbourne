// One council: its street tree request channel and where a petition goes.
import { useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, CircleAlert, Copy } from 'lucide-react'

import { channelsFor } from '@/data/councilChannels'
import type { Council, CouncilChannels } from '@/types'

const BUTTON =
  'inline-flex items-center gap-2 rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.03] active:scale-[0.98]'
function when(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

interface CouncilCardProps {
  council: Council
  via: string | null
}

export function CouncilCard({ council, via }: CouncilCardProps) {
  const channels = channelsFor(council.id)

  return (
    <article className="fade-up overflow-hidden rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] shadow-[var(--shadow-card)]">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] px-7 pb-5 pt-6">
        <div>
          <p className="label">City of</p>
          <h2 className="mt-1.5 text-[30px] font-semibold leading-[1.1] tracking-[-0.035em]">{council.name}</h2>
          <p className="mt-1.5 text-[13.5px] text-[var(--ink-3)]">
            {council.region} region · canopy target {council.goal}% by {council.goalYear}
          </p>
        </div>
        {via && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-3 py-1 text-[11.5px] font-medium text-[var(--leaf)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--leaf-bright)]" />
            {via}
          </span>
        )}
      </header>

      {channels ? (
        <>
          <Step title="Request a street tree" note="Formal request. The council keeps the record.">
            <RequestStep council={council} channels={channels} />
          </Step>
          <Step title="Send your petition" note="Community correspondence goes here.">
            <PetitionStep council={council} channels={channels} />
          </Step>
          <div className="flex flex-wrap justify-between gap-2 bg-[var(--sunk)] px-7 py-4 text-[12.5px] text-[var(--ink-3)]">
            <span>
              General enquiries{' '}
              <a href={`tel:${channels.phone.replace(/\s/g, '')}`} className="font-tech text-[var(--ink-2)] hover:text-[var(--leaf)]">
                {channels.phone}
              </a>{' '}
              ·{' '}
              <a href={`mailto:${channels.email}`} className="text-[var(--ink-2)] hover:text-[var(--leaf)]">
                {channels.email}
              </a>
            </span>
            <span>All links are published by the council</span>
          </div>
        </>
      ) : (
        <Step title="Not yet covered">
          <h3 className="text-[18px] font-semibold leading-snug tracking-[-0.02em]">
            We have not checked {council.name}'s channels yet.
          </h3>
          <p className="mt-2 max-w-[58ch] text-[14.5px] leading-relaxed text-[var(--ink-2)]">
            Until we have, use the council's own website and switchboard. A council is added here only
            after we read its pages and record the date.
          </p>
        </Step>
      )}
    </article>
  )
}

function Step({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-7 gap-y-1.5 border-b border-[var(--line)] px-7 py-6 last:border-b-0 sm:grid-cols-[148px_1fr]">
      <div className="label pt-1">
        {title}
        {note && (
          <span className="mt-1.5 block text-[12px] font-normal normal-case leading-relaxed tracking-normal">
            {note}
          </span>
        )}
      </div>
      <div>{children}</div>
    </div>
  )
}

function Verified({ date }: { date: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-3)]">
      <Check size={13} strokeWidth={2.5} className="text-[var(--leaf-bright)]" />
      Checked <span className="font-tech">{when(date)}</span>
    </span>
  )
}

function RequestStep({ council, channels }: { council: Council; channels: CouncilChannels }) {
  const note = channels.requestNote ? ` ${channels.requestNote}` : ''

  if (channels.requestChannel === 'phone_email_only')
    return (
      <>
        <h3 className="text-[18px] font-semibold leading-snug tracking-[-0.02em]">
          {council.name} publishes no online channel for tree requests.
        </h3>
        <p className="mt-2 max-w-[58ch] text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          Call the council and ask for a new street tree at your address.{note}
        </p>
        <span className="mt-3 inline-flex items-center gap-2 rounded-[10px] bg-[rgba(242,183,5,.12)] px-3 py-2 text-[13px] font-medium text-[var(--warn-ink)]">
          <CircleAlert size={15} strokeWidth={2} />
          No public request form
        </span>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <a href={`tel:${channels.phone.replace(/\s/g, '')}`} className="font-tech text-[22px] font-medium">
            {channels.phone}
          </a>
          <Verified date={channels.verified} />
        </div>
      </>
    )

  const dedicated = channels.requestChannel === 'dedicated_form'
  return (
    <>
      <h3 className="text-[18px] font-semibold leading-snug tracking-[-0.02em]">
        {dedicated
          ? `${council.name} has a street tree request form.`
          : `${council.name} has no separate tree form.`}
      </h3>
      <p className="mt-2 max-w-[58ch] text-[14.5px] leading-relaxed text-[var(--ink-2)]">
        {dedicated
          ? 'Use it to ask for a new tree on your nature strip. The council assesses the site and plants in its next season.'
          : "Lodge a new tree request through the council's general request form, or call customer service."}
        {note}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <a href={channels.requestUrl!} target="_blank" rel="noopener" className={BUTTON}>
          Open the request form
          <ArrowUpRight size={15} strokeWidth={2} />
        </a>
        <Verified date={channels.verified} />
      </div>
    </>
  )
}

function PetitionStep({ council, channels }: { council: Council; channels: CouncilChannels }) {
  return (
    <>
      <h3 className="text-[18px] font-semibold leading-snug tracking-[-0.02em]">
        Where {council.name} receives community correspondence.
      </h3>
      <p className="mt-2 max-w-[58ch] text-[14.5px] leading-relaxed text-[var(--ink-2)]">
        You send the petition yourself. Grow Melbourne sends nothing on your behalf.
      </p>
      <div className="mt-4">
        {channels.petitionEmail ? (
          <EmailAddress value={channels.petitionEmail} />
        ) : (
          <a
            href={channels.petitionFormUrl!}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-5 py-2.5 text-[14px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
          >
            Council contact form
            <ArrowUpRight size={14} strokeWidth={2} />
          </a>
        )}
      </div>
    </>
  )
}

const COPIED_FOR = 1600

function EmailAddress({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), COPIED_FOR)
  }

  return (
    <span className="inline-flex max-w-full items-stretch overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--field)]">
      <span className="min-w-0 select-all truncate px-3.5 py-2.5 font-tech text-[17px] font-medium">{value}</span>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy email address"
        className={`flex shrink-0 items-center gap-1.5 border-l border-[var(--line)] bg-[var(--card)] px-3.5 text-[13px] font-medium transition-colors hover:bg-[var(--leaf-soft)] hover:text-[var(--leaf)] ${
          copied ? 'text-[var(--leaf)]' : 'text-[var(--ink-2)]'
        }`}
      >
        {copied ? <Check size={14} strokeWidth={2.5} /> : <Copy size={14} strokeWidth={2} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  )
}
