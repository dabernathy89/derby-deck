export const scoringNames = {
  average: 'Average of all heats',
  'drop-slowest': 'Average after dropping the slowest heat',
  fastest: 'Single fastest heat',
} as const

export interface CrewLane {
  lane: number
  carId: string
  carName: string
  number: number | null
  racer: string
  group: string
  photo: string | null
  elapsedTicks: number | null
  place: number | null
  dnf: boolean
}

export function seconds(ticks: number | null, precision: 3 | 4) {
  if (ticks === null) return '—'
  const displayed = precision === 3 ? Math.round(ticks / 10) / 1000 : ticks / 10000
  return displayed.toFixed(precision)
}

export function ticksFromSeconds(input: string) {
  const text = input.trim()
  if (!/^(?:\d+(?:\.\d{0,4})?|\.\d{1,4})$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const ticks = Number(whole) * 10000 + Number(fraction.padEnd(4, '0'))
  return Number.isSafeInteger(ticks) && ticks > 0 ? ticks : null
}

export function showDate(value: string | null) {
  return value ? new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Time unavailable'
}
