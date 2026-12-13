import { computed } from 'vue'
import { tables, type DerbyStore } from '@derby-deck/domain'
import { useRows } from './store'

export function useRoster(store: DerbyStore) {
  const event = useRows(store, tables.events.first())
  const packs = useRows(store, tables.packs)
  const dens = useRows(store, tables.dens)
  const racers = useRows(store, tables.racers)
  const cars = useRows(store, tables.cars)
  const packNames = computed(() => new Map(packs.value.map(pack => [pack.id, pack.name])))
  const denOptions = computed(() => dens.value.map(den => {
    const pack = den.packId ? packNames.value.get(den.packId) : ''
    return { ...den, pack: pack || '', label: [pack, den.name].filter(Boolean).join(' · ') }
  }).sort((a, b) => a.label.localeCompare(b.label)))
  const people = computed(() => {
    const denById = new Map(denOptions.value.map(den => [den.id, den]))
    return racers.value.map(racer => {
      const den = racer.denId && denById.get(racer.denId)
      return { ...racer, group: den ? den.label : 'No den assigned', den: den ? den.name : '', pack: den ? den.pack : '' }
    }).sort((a, b) => a.name.localeCompare(b.name) || a.group.localeCompare(b.group))
  })
  const roster = computed(() => {
    const personById = new Map(people.value.map(person => [person.id, person]))
    return cars.value.map(car => ({ ...car, racer: personById.get(car.racerId)! }))
      .sort((a, b) => a.racer.name.localeCompare(b.racer.name) || a.name.localeCompare(b.name))
  })
  return { district: computed(() => event.value?.kind === 'district'), denOptions, people, roster }
}

export function matchesSearch(query: string, ...values: (string | number | null)[]) {
  const words = query.toLocaleLowerCase().trim().split(/\s+/)
  const text = values.filter(value => value !== null).join(' ').toLocaleLowerCase()
  return words.every(word => text.includes(word))
}

export function messageFor(error: unknown) {
  return error instanceof Error ? error.message : 'The change could not be saved. Review the form and try again.'
}
