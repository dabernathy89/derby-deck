import { describe, expect, it } from 'vitest'
import { parseRosterCsv, readRosterText } from './roster-files'

describe('district roster files', () => {
  it('retains names, keys and descriptions with comma, quote and newline characters', () => {
    const file = '\uFEFFPack,Den,Racer name,Car name,Description,Racer key,Car key\r\n' +
      'West,Wolves,"Avery, Sam",Blue,"Blue ""wedge""\nwith stripes",r20,c13\r\n'
    expect(parseRosterCsv(file)).toEqual([{
      pack: 'West', den: 'Wolves', racer: 'Avery, Sam', car: 'Blue', description: 'Blue "wedge"\nwith stripes',
      racerKey: 'r20', carKey: 'c13',
    }])
  })
  it('reports an incomplete file without importing partial data', async () => {
    for (const file of ['den,racer\nWolves,Sam', 'den,racer,car\nWolves,Sam,Blue\nWolves,,Green',
      'den,racer,car\nWolves,Sam,"Blue', 'den,racer,car\nWolves,Sam,Blue,Stripes',
      'den,racer,car,car name\nWolves,Sam,Blue,Green', '[{"den":"Wolves","racer":1,"car":"Blue"}]']) {
      await expect(readRosterText(file)).rejects.toThrow()
    }
  })
  it('reads a JSON roster and excludes incoming numbers from the preview', async () => {
    expect(await readRosterText('[{"den":"Wolves","racer":"Sam","car":"Blue","number":20}]')).toEqual([
      { den: 'Wolves', racer: 'Sam', car: 'Blue' },
    ])
    expect(parseRosterCsv('den,racer,car,Number\nWolves,Sam,Blue,20')).toEqual([
      { den: 'Wolves', racer: 'Sam', car: 'Blue' },
    ])
  })
  it('requires a self-contained roster photo usable offline', async () => {
    await expect(readRosterText('den,racer,car,photo\nWolves,Sam,Blue,https://example.org/car.jpg')).rejects.toThrow('embedded')
  })
})
