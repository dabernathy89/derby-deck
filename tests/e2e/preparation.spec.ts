import type { Page } from '@playwright/test'
import { expect, openHome, test } from './fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
async function openSection(page: Page, name: string) {
  await page.getByRole('navigation').getByText(name, { exact: true }).click()
}

async function selectRace(page: Page, name: string) {
  await page.getByRole('complementary').getByRole('button', { name: new RegExp('^' + name + ' ') }).click()
}

async function importRoster(page: Page, content: string) {
  await button(page, 'Import roster').click()
  await field(page, 'Roster file').setInputFiles({ name: 'district.csv', mimeType: 'text/csv', buffer: Buffer.from(content) })
  await button(page, 'Review import').click()
}

test('race navigation appears when the first race is added', async ({ page, meet }) => {
  await openHome(page, meet)
  await field(page, 'Event name').fill('Pack 101 Derby')
  await button(page, 'Create event').click()

  const navigation = page.getByRole('navigation', { name: 'Event navigation' })
  await navigation.getByRole('link', { name: 'Setup', exact: true }).click()
  await expect(navigation.locator('[aria-current="page"]')).toHaveText(['Setup'])
  await expect(navigation.getByRole('heading', { name: 'Races' })).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  const sections = page.getByRole('navigation', { name: 'Sections' })
  await expect(sections).toBeVisible()
  const racesButton = sections.getByRole('button', { name: 'Races' })
  await expect(racesButton).toHaveCount(0)
  await button(page, 'Add race').click()
  await field(page, 'Race name').fill('Pack finals')
  await button(page, 'Save race').click()
  await racesButton.click()
  const race = navigation.getByRole('link', { name: /^Pack finals/ })
  await race.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pack finals')

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(race).toBeVisible()
  await expect(race).toHaveAttribute('aria-current', 'page')
})

test('a district clerk imports two packs, checks in two cars for one racer and reconciles race entries on a spare laptop',
  async ({ page, browser, meet }) => {
    page.setDefaultTimeout(8_000)
    await page.setViewportSize({width:1440, height:900})
    await openHome(page, meet)
    await field(page, 'Event type').selectOption('district')
    await field(page, 'Event name').fill('District finals')
    await button(page, 'Create event').click()
    await expect(page.getByTestId('event-title')).toHaveText('District finals')
    const eventURL = page.url()
    await button(page, 'Add pack').click()
    await field(page, 'Pack name').fill('Pack 1')
    await button(page, 'Save pack').click()
    await button(page, 'Add den').click()
    await field(page, 'Pack').selectOption({ label: 'Pack 1' })
    await field(page, 'Den name').fill('Wolves')
    await button(page, 'Save den').click()
    await openSection(page, 'Roster')
    await expect(page.getByText('No racers registered.', { exact: true })).toBeVisible()

    // Include the image inline to exercise import and sync without external network assets.
    const carImage = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 80
      canvas.height = 48
      const context = canvas.getContext('2d')!
      context.fillStyle = '#164c87'
      context.fillRect(0, 0, 80, 48)
      return canvas.toDataURL('image/png')
    })
    const rows = [
      'pack,den,racer,car,racerKey,carKey,photo',
      `Pack 1,Wolves,Jamie Lane,Blue coupe,j1,c1,"${carImage}"`,
      'Pack 2,Wolves,Jamie Lane,Green wedge,j2,c2,',
    ].join('\r\n')
    await importRoster(page, rows)
    await expect(page.getByText('Pack 1', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Pack 2', { exact: true }).first()).toBeVisible()
    await button(page, 'Confirm import').click()
    await importRoster(page, rows.replace('Green wedge', 'Green coupe'))
    await expect(page.getByRole('status').filter({hasText:'0 added · 1 changed · 1 unchanged'})).toBeVisible()
    await button(page, 'Confirm import').click()
    await page.screenshot({path:test.info().outputPath('roster-1440.png')})

    await openSection(page, 'Setup')
    await button(page, 'Add track').click()
    await field(page, 'Track name').fill('Gym')
    await field(page, 'Number of lanes').fill('4')
    await field(page, 'Lane 3').uncheck()
    await button(page, 'Save track').click()
    for (const name of ['Main', 'Outlaw']) {
      await button(page, 'Add race').click()
      await field(page, 'Race name').fill(name)
      await field(page, 'Track').selectOption({ label: 'Gym' })
      if (name === 'Main') {
        await field(page, 'Decimal places').selectOption('4')
        await field(page, 'Scoring method').selectOption('drop-slowest')
        await field(page, 'A racer can receive more than one award').uncheck()
        await page.getByText('Awards by den', { exact: true }).click()
        await field(page, 'Pack 1 · Wolves').fill('2')
      } else await field(page, 'Result format').selectOption('place')
      await button(page, 'Save race').click()
    }

    await openSection(page, 'Roster')
    await button(page, 'Add racer').click()
    await field(page, 'Racer name').fill('Avery Reed')
    await page.locator('form').filter({has:field(page, 'Racer name')}).getByLabel('Den', {exact:true}).selectOption({label:'Pack 1 · Wolves'})
    await button(page, 'Save racer').click()
    for (const name of ['Red truck', 'Silver car']) {
      await button(page, 'Add car').click()
      await field(page, 'Car name').fill(name)
      await button(page, 'Save car').click()
    }
    await openSection(page, 'Check-in')
    for (const [index, name] of ['Red truck', 'Silver car', 'Blue coupe'].entries()) {
      await field(page, 'Search cars').fill(name)
      await button(page, 'Check in ' + name).click()
      await expect(field(page, 'Car number')).toHaveValue(String(index + 1))
      if (index === 1) {
        await field(page, 'Car number').fill('1')
        await expect(page.getByText(/used by Red truck/)).toBeVisible()
        for (const size of [{width:820,height:1180}, {width:390,height:844}]) {
          await page.setViewportSize(size)
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width)
          await page.screenshot({path:test.info().outputPath('check-in-' + size.width + '.png')})
        }
        await page.setViewportSize({width:1440, height:900})
        await field(page, 'Car number').fill('2')
      }
      await field(page, 'Weight').fill('4.9')
      await page.getByRole('button', { name: /^Check in #/ }).click()
      await expect(field(page, 'Search cars')).toBeVisible()
    }
    await openSection(page, 'Entries')
    for (const [race, cars] of [['Main', ['Red truck', 'Blue coupe']], ['Outlaw', ['Red truck', 'Silver car']]] as const) {
      await selectRace(page, race)
      await page.getByRole('button', { name: /not entered/i }).click()
      for (const car of cars) {
        await page.getByRole('listitem').filter({ hasText: car }).getByRole('button', { name: 'Enter', exact: true }).click()
      }
    }
    await selectRace(page, 'Main')
    await page.getByRole('button', { name: /^Entered/ }).click()
    await page.getByRole('listitem').filter({ hasText: 'Red truck' }).getByRole('button', { name: 'Withdraw', exact: true }).click()

    const spare = await browser.newContext()
    try {
      const other = await spare.newPage()
      await other.goto(eventURL)
      await expect(other.getByTestId('event-title')).toHaveText('District finals')
      await openSection(other, 'Entries')
      await other.getByRole('button', { name: /^Withdrawn/ }).click()
      await expect(other.getByRole('listitem').filter({ hasText: 'Red truck' })).toContainText('Avery Reed')
      await selectRace(other, 'Outlaw')
      await other.getByRole('button', { name: /^Entered/ }).click()
      for (const name of ['Red truck', 'Silver car']) {
        await expect(other.getByRole('listitem').filter({ hasText: name })).toContainText('Avery Reed')
      }
      await selectRace(other, 'Main')
      await other.setViewportSize({width:1280,height:800})
      await other.screenshot({path:test.info().outputPath('entries-1280.png')})
      const photo = other.getByRole('img', { name: 'Blue coupe car photo' })
      await expect(photo).toBeVisible()
      expect(await photo.evaluate(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0)).toBe(true)
      await spare.setOffline(true)
      await other.reload()
      await expect(other.getByTestId('event-title')).toHaveText('District finals')
      await openSection(other, 'Entries')
      await expect(other.getByRole('img', { name: 'Blue coupe car photo' })).toBeVisible()
    } finally { await spare.close() }
  })

test('a district roster with 240 cars reaches existing, joining and late profiles', async ({ page, browser, meet }) => {
  await openHome(page, meet)
  await field(page, 'Event type').selectOption('district')
  await field(page, 'Event name').fill('District roster rehearsal')
  await button(page, 'Create event').click()
  await expect(page.getByTestId('event-title')).toBeVisible()
  await openSection(page, 'Roster')
  const rosterUrl = page.url()

  const early = await browser.newPage()
  const joining = await browser.newPage()
  const late = await browser.newPage()
  try {
    await early.goto(rosterUrl)
    await expect(early.getByTestId('event-title')).toHaveText('District roster rehearsal')
    const rows = Array.from({ length: 240 }, (_, i) => {
      const pack = Math.floor(i / 24) + 1
      const den = (Math.floor(i / 4) % 6) + 1
      return ['Pack ' + pack, 'Den ' + den, 'Racer ' + i, 'Car ' + i, 'r' + i, 'c' + i].join(',')
    })
    await importRoster(page, ['pack,den,racer,car,racerKey,carKey', ...rows].join('\n'))
    await expect(page.getByRole('status').filter({ hasText: '240 added' })).toBeVisible()
    await button(page, 'Confirm import').click()
    await joining.goto(rosterUrl)
    await expect(page.getByText(/240 racers · 240 cars/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Synced. Sync details', exact: true })).toBeVisible({ timeout: 40000 })
    await late.goto(rosterUrl)

    for (const observer of [early, joining, late]) {
      await expect(observer.getByText(/240 racers · 240 cars/)).toBeVisible({ timeout: 40000 })
      await field(observer, 'Search roster').fill('Car 239')
      await expect(observer.getByRole('row').filter({ hasText: 'Racer 239' })).toContainText('Pack 10 · Den 6')
    }
  } finally {
    await Promise.all([early.close(), joining.close(), late.close()])
  }
})
