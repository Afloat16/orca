import { pathToFileURL } from 'node:url'
import path from 'node:path'
const { chromium } = await import(pathToFileURL(path.join(process.cwd(), 'node_modules/playwright/index.mjs')).href)
import { writeFile } from 'node:fs/promises'

const prefix = process.argv[2] ?? 'baseline'
const root = process.env.RUNNER_TEMP ?? process.cwd()
const browser = await chromium.launch({ executablePath: process.env.ORCA_FIXTURES_BROWSER, headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 720 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:5197/fixtures.html?id=status-bar/usage/UsageMachine:followingRemoteIcon&theme=dark')
  await page.locator('html[data-fixture-state="ready"]').waitFor({ timeout: 60000 })
  await page.evaluate(() => {
    window.events = []
    for (const name of ['focusin', 'pointerleave']) document.addEventListener(name, event => {
      if (window.events.length > 80) return
      const target = event.target
      window.events.push({ type: name, label: target?.getAttribute?.('aria-label'), slot: target?.getAttribute?.('data-slot'), text: target?.textContent?.slice(0, 45) })
    }, true)
  })
  const trigger = page.getByRole('menuitem', { name: 'Usage options', exact: true })
  await trigger.click()
  const left = page.getByRole('radio', { name: 'Left', exact: true })
  await left.waitFor({ state: 'visible' })
  const from = await trigger.boundingBox()
  const to = await left.boundingBox()
  await page.screenshot({ path: `${root}/orca67123-${prefix}-open.png` })
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 24 })
  const visible = await left.isVisible()
  await page.screenshot({ path: `${root}/orca67123-${prefix}-crossed.png` })
  const evidence = { prefix, visibleAfterCrossing: visible, from, to, errors, events: await page.evaluate(() => window.events) }
  await writeFile(`${root}/orca67123-${prefix}-interaction.json`, JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify(evidence))
  if (visible) throw new Error('Expected baseline pointer crossing to expose the reported dismissal')
} finally {
  await browser.close()
}
