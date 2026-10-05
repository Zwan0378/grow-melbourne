import { ExternalLink } from 'lucide-react'

import { InfoNote } from '@/components/ui/InfoNote'
import { Ref } from '@/components/ui/Ref'
import { LIVING_MELBOURNE, PUBLIC_LAND_TARGETS } from '@/data/notes'
import type { Suburb } from '@/types'

interface TargetSourceProps {
  suburb: Suburb
  onToggle: (open: boolean) => void
}

const LINK =
  'flex w-fit items-center gap-1.5 text-[13px] font-medium text-[var(--leaf)] underline decoration-[var(--leaf-line)] underline-offset-4 hover:decoration-[var(--leaf)]'

// where the council's canopy target comes from, with the published source
export function TargetSource({ suburb, onToggle }: TargetSourceProps) {
  const council = suburb.council
  const own = council.goalBasis === 'council'
  const publicOnly = PUBLIC_LAND_TARGETS[council.id]
  const regional = `the ${council.goal} per cent target that Living Melbourne set for the ${council.region.toLowerCase()} region in 2019 stands`

  return (
    <InfoNote label="Where this target comes from" onToggle={onToggle}>
      <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
        {own
          ? `The City of ${council.name} publishes a ${council.goal} per cent canopy target for`
          : publicOnly
            ? `The City of ${council.name}'s own ${publicOnly.goal} per cent target covers public land only, so ${regional}`
            : `The City of ${council.name} has no published canopy target, so ${regional}`}{' '}
        <span className="whitespace-nowrap">
          {own ? `${council.goalYear}.` : 'in.'}
          <Ref n={6} suburb={suburb} />
        </span>
      </p>
      <a href={own ? council.goalSource : LIVING_MELBOURNE.href} target="_blank" rel="noreferrer" className={LINK}>
        {own ? `City of ${council.name} urban forest strategy` : `${LIVING_MELBOURNE.title}, Table 2`}
        <ExternalLink size={13} strokeWidth={2} />
      </a>
      {publicOnly && (
        <a href={publicOnly.href} target="_blank" rel="noreferrer" className={LINK}>
          City of {council.name} urban forest strategy
          <ExternalLink size={13} strokeWidth={2} />
        </a>
      )}
    </InfoNote>
  )
}
