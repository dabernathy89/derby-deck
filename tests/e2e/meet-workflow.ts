import type { Page } from '@playwright/test'
import { expect, openHome, type LocalMeet } from './fixture'

export const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true})
export const field = (page:Page, name:string) => page.getByLabel(name,{exact:true})
export async function section(page:Page, name:string) {
  await page.locator('#workspace-nav').getByRole('link',{name,exact:true}).click()
}
export async function openRace(page:Page, name:string) {
  await page.locator('#workspace-nav').getByRole('link',{name:new RegExp('^'+name+'(?: |$)')}).click()
}

/** Pack and district events start with no timer, so pick the simulator before racing. */
export async function chooseSimulator(page:Page) {
  await button(page,'Test timer').click()
  await button(page,'Use simulator').click()
  await expect(page.getByText(/· Simulator connected$/)).toBeVisible()
  await button(page,'Done').click()
}

/** Set up a small race through the same entry points a pack volunteer uses. */
export async function prepareMeet(page:Page,meet:LocalMeet,secondTrackName?:string) {
  await openHome(page,meet)
  await field(page,'Event name').fill('Pack race day')
  await button(page,'Create event').click()
  await expect(page.getByTestId('event-title')).toHaveText('Pack race day')
  const url=page.url()
  for (const name of secondTrackName ? ['Gym',secondTrackName] : ['Gym']) {
    await button(page,'Add track').click()
    await field(page,'Track name').fill(name)
    await field(page,'Number of lanes').fill('2')
    await button(page,'Save track').click()
  }
  for(const [name,mode] of [['Main','time'],['Outlaw','place']] as const) {
    await button(page,'Add race').click()
    await field(page,'Race name').fill(name)
    await field(page,'Result format').selectOption(mode)
    await field(page,'Track').selectOption({label:name === 'Outlaw' && secondTrackName ? secondTrackName : 'Gym'})
    await field(page,'Decimal places').selectOption('4')
    await button(page,'Save race').click()
  }
  await section(page,'Roster')
  await button(page,'Import roster').click()
  await field(page,'Roster file').setInputFiles({name:'roster.csv',mimeType:'text/csv',buffer:Buffer.from('den,racer,car\nLions,Avery Reed,Blue coupe\nWolves,Jamie Fox,Silver car')})
  await button(page,'Review import').click()
  await button(page,'Confirm import').click()
  await section(page,'Check-in')
  for(const name of ['Blue coupe','Silver car']) {
    await field(page,'Search cars').fill(name)
    await button(page,'Check in '+name).click()
    for(const race of ['Main','Outlaw']) await field(page,race).check()
    await page.getByRole('button',{name:/^Check in #/}).click()
  }
  return url
}
