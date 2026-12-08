import { expect, test } from './fixture'
import { button, field, openRace, prepareMeet } from './meet-workflow'

test('two operators race simultaneously, recover a missing finish on the spare, and choose between both offline results', async ({page,browser,meet})=>{
  const url=await prepareMeet(page,meet,'Cafeteria')
  for(const name of ['Outlaw','Main']) {
    await openRace(page,name)
    await button(page,'Generate schedule').click()
    await button(page,'Start racing').click()
  }
  await button(page,'Test timer').click()
  await expect(page.getByText(/^Gym ·/)).toBeVisible()
  await button(page,'Test lanes').click()
  await expect(page.getByText('Reporting',{exact:true}).first()).toBeVisible()
  await button(page,'Done').click()
  const spare=await browser.newContext()
  try {
    const other=await spare.newPage()
    await other.goto(url)
    await openRace(other,'Outlaw')
    await button(other,'Test timer').click()
    await expect(other.getByText(/^Cafeteria ·/)).toBeVisible()
    await button(other,'Done').click()
    await button(other,'Simulate finish').click()
    await openRace(other,'Main')
    await expect(button(other,'Enter results by hand')).toBeVisible()
    await meet.stop()
    await button(page,'Simulate finish').click()
    await expect(button(page,'Heat 1 record')).toBeVisible()
    await openRace(page,'Outlaw')
    await openRace(page,'Main')
    await expect(button(page,'Heat 1 record')).toBeVisible()
    await button(other,'Enter results by hand').click()
    await field(other,'Lane 1 time (seconds)').fill('3.1234')
    await field(other,'Lane 2 time (seconds)').fill('3.1235')
    await button(other,'Save heat 1').click()
    await expect(button(other,'Heat 1 record')).toBeVisible()
    await meet.start()
    await expect(page.getByText(/two results|conflicting results|choose the result/i).first()).toBeVisible({timeout:45000})
    await button(page,'Heat 1 record').click()
    const headers=await page.getByRole('region',{name:'Compare recorded runs'}).locator('thead th').allTextContents()
    const manualIndex=headers.findIndex(label=>label.includes('By hand'))-1
    expect(manualIndex).toBeGreaterThan(0)
    await button(page,'Count result '+manualIndex).click()
    await expect(page.getByText('3.1234',{exact:false}).first()).toBeVisible()
    await page.getByRole('button',{name:/Sync details/}).click()
    await expect(page.getByTestId('peer-receipts')).toContainText(/(3 of 3|4 of 4)/,{timeout:40000})
  } finally {await spare.close()}
})
