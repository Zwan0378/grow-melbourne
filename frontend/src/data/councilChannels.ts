// Where each council receives street tree requests and community correspondence.
// Every entry is copied from the council's own website and dated when checked.
// A council without an entry shows as not yet covered.
import type { CouncilChannels } from '@/types'

export const COUNCIL_CHANNELS: readonly CouncilChannels[] = [
  {
    councilId: 'brimbank',
    requestChannel: 'general_enquiry_form',
    requestUrl: 'https://www.brimbank.vic.gov.au/report-it',
    requestNote: 'New tree requests lodged by 28 February are planted in the same year.',
    petitionEmail: 'info@brimbank.vic.gov.au',
    petitionFormUrl: null,
    phone: '03 9249 4000',
    email: 'info@brimbank.vic.gov.au',
    verified: '2026-09-09',
    verifiedBy: 'Zifan',
  },
]

export function channelsFor(councilId: string): CouncilChannels | undefined {
  return COUNCIL_CHANNELS.find((entry) => entry.councilId === councilId)
}
