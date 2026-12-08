import { raceStandings, standingsData$, tables, type DerbyStore, type DisplayAssignment, type DisplayFrame, type DisplayRow } from '@derby-deck/domain'

/** Only the assigned race's presentation fields leave the operator store. */
export function makeDisplayFrame(store: DerbyStore, assignment: DisplayAssignment): DisplayFrame | null {
  const race = store.query(tables.races.where({id:assignment.raceId}).first())
  if (!race) return null
  const heats = store.query(tables.heats.where({raceId:race.id}).orderBy('number','asc'))
  const finishedHeats = heats.filter(heat => heat.status === 'finished').length
  const totalHeats = heats.length
  const current = heats.find(heat => heat.status === 'active')
  const deck = current ? heats.find(heat => heat.status === 'scheduled') : undefined
  const state = totalHeats > 0 && finishedHeats === totalHeats ? 'finished' : current ? 'racing' : 'between-heats'
  const frame: DisplayFrame = {raceName:race.name, group:'', heatNumber:null, finishedHeats, totalHeats, state, rows:[]}
  if (assignment.content === 'standings') {
    const den = assignment.denId ? store.query(tables.dens.where({id:assignment.denId}).first()) : null
    if (assignment.denId && !den) return null
    const pack = den?.packId ? store.query(tables.packs.where({id:den.packId}).first()) : null
    const result = raceStandings(store.query(standingsData$), race.id, assignment.denId)
    return {...frame, group: [pack?.name,den?.name].filter(Boolean).join(' · '),
      rows:result.rows.filter(row => row.place !== null).map(row => ({
        number:row.number, racer:row.racerName, car:row.carName, den:row.denName, photo:row.photo, lane:null, place:row.place, score:row.displayScore, tie:row.tied,
      })) }
  }
  if (!deck) return frame
  const rows: DisplayRow[] = []
  for (const lane of store.query(tables.lanes.where({heatId:deck.id}).orderBy('lane','asc'))) {
    const car = store.query(tables.cars.where({id:lane.carId}).first())
    if (!car?.number) continue
    const racer = store.query(tables.racers.where({id:car.racerId}).first())
    if (!racer) continue
    const den = racer.denId ? store.query(tables.dens.where({id:racer.denId}).first()) : null
    rows.push({number:car.number,racer:racer.name,car:car.name,den:den?.name || '',photo:car.photo,lane:lane.lane,place:null,score:null,tie:false})
  }
  return {...frame, heatNumber:deck.number, rows}
}
