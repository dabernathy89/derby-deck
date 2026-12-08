import type { FamilyPage } from '../../packages/domain/src/family'
import { test, expect } from './fixture'
import { button, field, openRace, prepareMeet, section } from './meet-workflow'

test('families see the approved snapshot and fields until the organizer republishes or withdraws it',async ({page,browser,meet},info) => {
  await prepareMeet(page,meet)
  await openRace(page,'Main')
  await button(page,'Generate schedule').click()
  await button(page,'Start racing').click()
  await button(page,'Enter results by hand').click()
  await field(page,'Lane 1 time (seconds)').fill('3.9000')
  await field(page,'Lane 2 time (seconds)').fill('3.1000')
  await button(page,'Save heat 1').click()
  await page.setViewportSize({width:390,height:844})
  const resultsTab=page.getByRole('navigation',{name:'Sections'}).getByRole('button',{name:'Results',exact:true})
  await resultsTab.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#workspace-nav').getByRole('link',{name:'Standings'})).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(resultsTab).toBeFocused()
  await page.keyboard.press('Enter')
  const publishLink=page.locator('#workspace-nav').getByRole('link',{name:'Publish',exact:true})
  await publishLink.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading',{name:'Publish',exact:true})).toBeFocused()
  await page.setViewportSize({width:1440,height:900})
  const preview=page.getByTestId('family-preview')
  await expect(preview).toContainText('Main results')
  await expect(preview).not.toContainText('Avery')
  await field(page,'Racer name').selectOption('initial')
  await field(page,'Times').focus()
  await page.keyboard.press('Space')
  await expect(field(page,'Times')).toBeChecked()
  await expect(preview).toContainText('Avery R.')
  await expect(preview).not.toContainText('Reed')
  await button(page,'Publish Main results').focus()
  await expect(button(page,'Publish Main results')).toBeFocused()
  await page.keyboard.press('Enter')
  const href=await page.getByRole('link',{name:'Family results link'}).getAttribute('href')
  const publicURL=new URL(href!,page.url())
  const jsonURL=new URL(publicURL.href)
  jsonURL.pathname='/api'+publicURL.pathname
  const visitors=await browser.newContext({viewport:{width:390,height:844}})
  try {
    const family=await visitors.newPage()
    await family.goto(publicURL.href)
    await expect(family.getByRole('heading',{name:'Main results'})).toBeVisible()
    expect(await family.locator('li').allTextContents()).toEqual(await preview.locator('li').allTextContents())
    expect(await family.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await family.screenshot({path:info.outputPath('family-390.png')})
    const json=async()=> (await (await visitors.request.get(jsonURL.href)).json()) as FamilyPage
    const published=await json()
    expect(published.rows).toHaveLength(2)
    for(const row of published.rows) expect(Object.keys(row).sort()).toEqual(['name','number','place','score'])
    expect(JSON.stringify(published)).not.toMatch(/Reed|Fox|Wolves|Lions|Blue coupe|Silver car/)
    await openRace(page,'Main')
    await button(page,'Correct result').click()
    await field(page,'Lane 1 time (seconds)').fill('3.0100')
    await button(page,'Save correction').click()
    await section(page,'Publish')
    await expect(page.getByText(/Results changed after publishing/)).toBeVisible()
    expect(await json()).toEqual(published)
    await field(page,'Times').uncheck()
    await field(page,'Car number').uncheck()
    await field(page,'Den').check()
    await button(page,'Publish correction').click()
    await expect(page.getByRole('status').filter({hasText:'Family results published.'})).toBeVisible()
    const corrected=await json()
    for(const row of corrected.rows) expect(Object.keys(row).sort()).toEqual(['den','name','place'])
    expect(corrected.rows[0]?.name).toBe('Avery R.')
    await expect(family.locator('li').first()).toContainText('Avery R.')
    await expect(family.locator('body')).not.toContainText('3.1000')
    await button(page,'Withdraw results').click()
    await button(page,'Confirm withdrawal').click()
    await expect(page.getByText('Published results withdrawn.')).toBeVisible()
    expect((await visitors.request.get(jsonURL.href)).status()).toBe(404)
    await expect(family.getByText('These results are unavailable.')).toBeVisible()
    await expect(family.locator('li')).toHaveCount(0)
  } finally { await visitors.close() }
})

test('published family rows fit a phone with long racer and den names', async ({page,browser,meet},info) => {
  const eventURL=new URL(await prepareMeet(page,meet))
  await openRace(page,'Main')
  const raceId=new URL(page.url()).searchParams.get('race')!
  const storeId=eventURL.pathname.split('/')[2]!
  const surname='Montgomery-Winterbourne-Constantinescu-'.repeat(2)+'Wright'
  const racer='Alexandria '+surname
  const den='NorthernWolves'.repeat(7)
  const photo=await page.evaluate(() => {
    const image=document.createElement('canvas')
    image.width=50; image.height=44
    const context=image.getContext('2d')!
    context.fillStyle='#d8e4e8'; context.fillRect(0,0,50,44)
    context.fillStyle='#224e69'; context.fillRect(4,21,42,11)
    return image.toDataURL('image/png')
  })
  const response=await page.request.put(meet.url+'/api/events/'+storeId+'/publications/'+raceId,{data:{
    version:0,eventName:'Lakeview District Derby',raceName:'District finals',
    fields:{place:true,number:true,photo:true,name:'full',den:true,score:true},sourceRevision:'phone-layout',
    entries:[
      {place:1,number:10001,photo,racer,den,score:'3.1234 s'},
      {place:2,number:10002,photo:null,racer:'Cole '+surname,den:'Lions',score:'3.2200 s'},
    ],
  }})
  expect(response.ok()).toBe(true)
  const phone=await browser.newContext({viewport:{width:390,height:844}})
  try {
    const family=await phone.newPage()
    await family.goto(meet.url+'/family/'+storeId+'/'+raceId)
    await expect(family.getByText(racer,{exact:true})).toBeVisible()
    await expect(family.getByText(den,{exact:true})).toBeVisible()
    const layout=await family.evaluate(() => ({
      viewport:innerWidth,width:document.documentElement.scrollWidth,
      numericLines:[...document.querySelectorAll('.family-number,.family-score,.place')].map(field => {
        const range=document.createRange()
        range.selectNodeContents(field)
        return range.getClientRects().length
      }),
      rows:[...document.querySelectorAll('li')].map(row => ({
        left:row.getBoundingClientRect().left,right:row.getBoundingClientRect().right,
        client:row.clientWidth,scrollWidth:row.scrollWidth,
      })),
    }))
    expect(layout.width).toBe(layout.viewport)
    expect(layout.numericLines.every(lines => lines === 1)).toBe(true)
    expect(layout.rows).toHaveLength(2)
    for (const row of layout.rows) {
      expect(row.scrollWidth).toBeLessThanOrEqual(row.client)
      expect(row.left).toBeGreaterThanOrEqual(0)
      expect(row.right).toBeLessThanOrEqual(layout.viewport)
    }
    await family.screenshot({path:info.outputPath('family-long-names-390.png')})
  } finally { await phone.close() }
})
