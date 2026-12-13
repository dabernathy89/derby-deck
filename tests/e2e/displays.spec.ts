import { chromium, type Page } from '@playwright/test'
import { expect, test } from './fixture'
import { button, chooseSimulator, field, openRace, prepareMeet, section } from './meet-workflow'

async function pair(manager:Page, screen:Page, name:string) {
  const code=await screen.getByTestId('pair-code').innerText()
  await button(manager,'Add display').click()
  await field(manager,'Code shown on the display').fill(code)
  await field(manager,'Display name').fill(name)
  await button(manager,'Add display').click()
  await expect(screen.getByTestId('display-name')).toHaveText(name)
}
async function assign(manager:Page,name:string,race:string,content:string) {
  await button(manager,'Change '+name).click()
  await field(manager,'Race').selectOption({label:race})
  await manager.getByRole('radio',{name:content,exact:true}).check()
  await button(manager,'Show on '+name).click()
}
test('two paired displays update independently and retain their last frame when disconnected', async({page,browser,meet},testInfo)=>{
  page.setDefaultTimeout(12000)
  await prepareMeet(page,meet)
  for(const race of ['Main','Outlaw']) {
    await openRace(page,race)
    await button(page,'Generate schedule').click()
    await button(page,'Start racing').click()
  }
  await section(page,'Displays')
  const href=await page.getByRole('link',{name:'Display link'}).getAttribute('href')
  expect(href).toBeTruthy()
  const link=new URL(href!,page.url()).href
  const gymBrowser=await chromium.launch()
  const gym=await gymBrowser.newContext({viewport:{width:1920,height:1080}})
  const hall=await browser.newContext({viewport:{width:1920,height:1080}})
  try {
    const tv=await gym.newPage(), scores=await hall.newPage()
    await Promise.all([tv.goto(link),scores.goto(link)])
    await pair(page,tv,'Gym projector')
    await pair(page,scores,'Hallway TV')
    await assign(page,'Gym projector','Main','On deck')
    await assign(page,'Hallway TV','Outlaw','Standings')
    await expect(tv.getByRole('heading',{name:/On deck/})).toBeVisible()
    await expect(tv.locator('body')).toContainText('Heat 2')
    await expect(scores.getByRole('heading',{name:'Standings',exact:true})).toBeVisible()
    await expect(scores.locator('body')).toContainText('Outlaw')
    await tv.screenshot({path:testInfo.outputPath('gym-projector.png')})
    await openRace(page,'Outlaw')
    await chooseSimulator(page)
    await button(page,'Simulate finish').click()
    await expect(scores.locator('body')).toContainText('Jamie Fox')
    await expect(tv.locator('body')).toContainText('Heat 2')
    await gym.setOffline(true)
    await expect(tv.getByText(/Not updated since/)).toBeVisible({timeout:30000})
    await openRace(page,'Main')
    await button(page,'Simulate finish').click()
    await expect(tv.locator('body')).toContainText('Heat 2')
    await expect(page.getByTestId('current-heat')).toContainText('Heat 2')
    await gym.setOffline(false)
    await page.getByRole('button',{name:/Sync details/}).click()
    await expect(page.getByTestId('sync-status')).toContainText('Synced',{timeout:45000})
    await expect(tv.getByText(/between heats|no heat on deck/i)).toBeVisible({timeout:25000})
    await expect(scores.getByTestId('display-name')).toHaveText('Hallway TV')
    await expect(tv.getByText(/Not updated since/)).toHaveCount(0)
    await expect(tv.getByRole('link',{name:'Roster'})).toHaveCount(0)
  } finally {await gymBrowser.close();await hall.close()}
})
