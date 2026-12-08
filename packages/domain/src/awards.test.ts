import { createStorePromise } from '@livestore/livestore'
import { makeInMemoryAdapter } from '@livestore/adapter-web'
import { expect, it } from 'vitest'
import { addDen, addTrack, allocateAwards, awardGroup, checkInCar, confirmAwards, createRace, enterCar, events, generateSchedule,
  initializeEvent, recordRun, registerCar, registerRacer, setRaceSettings, schema, standingsData$, startRace, tables, type Standing } from './index'

function row(car: number, racer: number, score: number, place: number): Standing {
  return { carId:String(car), number:car, carName:'Car ' + car, photo:null, racerId:String(racer), racerName:'Racer ' + racer,
    denId:'den', denName:'Bears', packId:null, packName:'', heats:2, place, overallPlace:place, tied:false,
    score, displayScore:String(score), points:null }
}
it('awards three slots to four cars when second place is shared, retaining the next standings place', () => {
  const sorted = [row(1,1,3,1), row(2,2,3.1,2), row(3,3,3.1,2), row(4,4,3.2,4), row(5,5,3.3,5)]
  const result = allocateAwards(sorted,3,true,new Map())
  expect(result.winners.map(w => [w.number, w.place, w.standingsPlace, w.tied])).toEqual([
    [1,1,1,false], [2,2,2,true], [3,2,2,true], [4,3,4,false],
  ])
  const twoCars = [row(1,1,3,1), row(2,2,3.1,2), row(3,2,3.1,2), row(4,4,3.2,4)]
  const limited = allocateAwards(twoCars,2,false,new Map([['1','Main overall']]))
  expect(limited.winners.map(w => [w.number,w.place,w.tied])).toEqual([[2,1,false],[4,2,false]])
  expect(limited.skipped.map(w => w.number)).toEqual([1,3])
})

it('saves official groups in confirmation order and requires review after a correction even when rounded places stay the same', async () => {
  const store = await createStorePromise({ storeId:crypto.randomUUID(), schema, adapter:makeInMemoryAdapter(), disableDevtools:true })
  try {
    initializeEvent(store,'Race day')
    const trackId = addTrack(store,'Track',2,[1,2]), den = addDen(store,'Bears')
    const race = createRace(store,'Main','time',{trackId,overallAwards:1,denAwards:1,multipleAwards:false})
    const cars = ['Ava Fox','Kelly King'].map(racer => {
      const car = registerCar(store,registerRacer(store,racer,den),{name:racer+' car'})
      checkInCar(store,car); enterCar(store,race,car)
      return car
    })
    const group = (id:string|null) => awardGroup(store.query(standingsData$),store.query(tables.awardConfirmations),race,id)!
    generateSchedule(store,race)
    expect(() => confirmAwards(store,group(null),'Clerk')).toThrow('Finish the group')
    startRace(store,race)
    for (let i=0;i<2;i++) {
      const heat = store.query(tables.heats.where({raceId:race,status:'active'}).first())!
      const lanes = store.query(tables.lanes.where({heatId:heat.id})).map(row => ({lane:row.lane,elapsedTicks:row.carId===cars[0]?30000:31000,place:null}))
      recordRun(store,{id:crypto.randomUUID(),heatId:heat.id,source:'manual',actor:'Judge',recordedAt:new Date().toISOString(),kind:'initial',previousId:null,lanes})
    }
    const originalDen = group(den)
    confirmAwards(store,group(null),'Clerk')
    expect(() => confirmAwards(store,originalDen,'Clerk')).toThrow('Review the award group')
    expect(group(den).winners).toMatchObject([{carId:cars[1],place:1,standingsPlace:2}])
    confirmAwards(store,group(den),'Clerk')
    expect(group(null).confirmed).toBe(true)
    expect(group(den).confirmed).toBe(true)
    const heat=store.query(tables.heats.where({raceId:race,number:1}).first())!
    const accepted=store.query(tables.runs.where({id:heat.resultId!}).first())!
    recordRun(store,{...accepted,actor:'Second judge', recordedAt:new Date().toISOString(), id:crypto.randomUUID(),previousId:accepted.id,
      kind:'correction',source:'manual',lanes:accepted.lanes.map(row => ({...row,elapsedTicks:row.elapsedTicks!+1}))})
    expect(group(null).confirmed).toBe(false)
    expect(group(den).confirmed).toBe(false)
    expect(group(null).confirmation?.winners).toMatchObject([{carId:cars[0]}])
    const stale=group(den).confirmation!
    store.commit(events.awardConfirmed({id:crypto.randomUUID(),raceId:race,denId:den,expectedId:stale.id,basis:stale.basis,operator:'Clerk',confirmedAt:new Date().toISOString()}))
    expect(group(den).confirmed).toBe(false)
    confirmAwards(store,group(null),'Clerk')
    confirmAwards(store,group(den),'Clerk')
    expect(group(null).confirmed && group(den).confirmed).toBe(true)
    setRaceSettings(store,race,{overallAwards:0})
    expect(group(den).confirmed).toBe(false)
    expect(group(den).winners).toMatchObject([{carId:cars[0]}])
  } finally { await store.shutdownPromise() }
})
