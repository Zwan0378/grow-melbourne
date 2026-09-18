export const MAX_REASONS = 4

// one report stores its reasons in a single column; the API splits on this to count them
export const REASON_SEP = ' | '

export const REPORT_REASONS: readonly string[] = [
  'No shade on the footpath',
  'School or childcare walking route',
  'Shopping strip or high street',
  'Playground or park needs shade',
  'Bus stop or station approach',
  'Car park with no canopy',
  'Empty nature strip',
  'Empty tree pit or stump',
  'Tree removed and not replaced',
]
