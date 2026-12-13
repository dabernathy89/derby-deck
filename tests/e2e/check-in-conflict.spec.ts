import { expect, test } from './fixture'
import { button, field, prepareMeet, section } from './meet-workflow'

test('two disconnected check-in tables reconcile duplicate physical labels and review the losing entry', async ({ page, browser, meet }) => {
  const url = await prepareMeet(page, meet)
  await section(page, 'Roster')
  await button(page, 'Import roster').click()
  await field(page, 'Roster file').setInputFiles({name:'late.csv',mimeType:'text/csv',buffer:Buffer.from('den,racer,car\nLions,Quinn West,Comet\nWolves,Reese Lane,Meteor')})
  await button(page, 'Review import').click()
  await button(page, 'Confirm import').click()
  await section(page, 'Check-in')
  const spare = await browser.newContext()
  try {
    const other = await spare.newPage()
    await other.goto(url)
    await section(other, 'Check-in')
    await expect(button(other, 'Check in Comet')).toBeVisible()
    await expect(button(other, 'Check in Meteor')).toBeVisible()
    await meet.stop()
    for (const [station, car] of [[page, 'Comet'], [other, 'Meteor']] as const) {
      await button(station, 'Check in ' + car).click()
      await expect(field(station, 'Car number')).toHaveValue('3')
      await field(station, 'Weight').fill('4.97')
      await field(station, 'Main').check()
      await button(station, 'Check in #3').click()
      await expect(station.getByText(car + ' checked in as #3.')).toBeVisible()
    }
    await meet.start()
    const conflicts = page.getByRole('region', {name:'Car number conflicts'})
    await expect(conflicts).toBeVisible({timeout:45000})
    await expect(other.getByRole('region', {name:'Car number conflicts'})).toBeVisible({timeout:45000})
    await page.reload()
    await expect(conflicts).toBeVisible()
    const lost = (await conflicts.locator('li strong').textContent())!.split(' · ')[0]!
    const holder = lost === 'Comet' ? ['Meteor', 'Reese Lane'] : ['Comet', 'Quinn West']
    await expect(conflicts).toContainText(`#3 was assigned to ${holder[0]} (${holder[1]})`)
    await button(page, 'Review number for ' + lost).click()
    await expect(field(page,'Car number')).toHaveValue('3')
    await expect(button(page,'Check in #3')).toBeDisabled()
    await expect(field(page,'Weight')).toHaveValue('4.97')
    await expect(field(page,'Main')).toBeChecked()
    await button(page,'Use 4, the next free number').click()
    await button(page,'Check in #4').click()
    await expect(page.getByText(lost + ' checked in as #4.')).toBeVisible()
    await expect(other.getByRole('region', {name:'Car number conflicts'})).toHaveCount(0, {timeout:45000})
    await section(other,'Entries')
    await expect(other.getByRole('listitem', {name:'#4 ' + lost})).toBeVisible()
    await expect(other.getByRole('listitem', {name:'#3 ' + holder[0]})).toBeVisible()
  } finally { await spare.close() }
})
