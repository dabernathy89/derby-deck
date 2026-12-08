import { expect, it } from 'vitest'
import { makeFamilyPage } from './family'

it('abbreviates each supported roster name format before writing a family row', () => {
  const fields = {place:false,number:false,photo:false,name:'initial' as const,den:false,score:false}
  const racers = ['Jamie André Smith','de la Cruz, Ada Marie','Reed, Avery','Sam','Ng,']
  const entries = racers.map((racer,i) => ({place:1,number:i + 1,photo:null,racer,den:'Wolves',score:'3.2345'}))
  expect(makeFamilyPage('Meet','Race',fields,entries).rows).toEqual([
    {name:'Jamie S.'},{name:'Ada d.'},{name:'Avery R.'},{name:'Sam'},{name:'N.'},
  ])
})
