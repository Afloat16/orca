import { pathToFileURL } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const { chromium } = await import(pathToFileURL(path.join(process.cwd(), 'node_modules/playwright/index.mjs')).href)
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const root = process.env.RUNNER_TEMP
const results = []
try {
  for (const theme of ['dark', 'light']) {
    for (const phase of ['before', 'after']) {
      const page = await browser.newPage({ viewport: { width: 560, height: 260 }, reducedMotion: 'reduce' })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(`http://127.0.0.1:5197/fixtures.html?id=sidebar/workspace-card/activity/RestoredNativeLineage:${phase}Restart&theme=${theme}`)
      await page.locator('html[data-fixture-state="ready"]').waitFor({ timeout: 60000 })
      await page.waitForFunction(() => document.querySelectorAll('[data-workspace-agent-row]').length === 2)
      const rows = await page.locator('[data-workspace-agent-row]').evaluateAll(elements => elements.map(element => ({ text: element.textContent, level: Number(element.getAttribute('aria-level') ?? 1), left: element.getBoundingClientRect().left })))
      assert.equal(rows.length, 2)
      assert.deepEqual(rows.map(row => row.level), phase === 'before' ? [1, 1] : [1, 2])
      assert.equal(errors.length, 0, errors.join('\n'))
      await page.locator('#component-fixture-frame').screenshot({ path: `${root}/orca-lineage-${phase}-${theme}.png` })
      results.push({ phase, theme, rows, errors })
      await page.close()
    }
  }
  await writeFile(`${root}/orca-lineage-rendered.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results))
} finally {
  await browser.close()
}
