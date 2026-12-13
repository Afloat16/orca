import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { writeFile } from 'node:fs/promises'
const { chromium } = await import(pathToFileURL(path.join(process.cwd(), 'node_modules/playwright/index.mjs')).href)
const prefix = process.argv[2] ?? 'baseline'
const root = process.env.RUNNER_TEMP ?? process.cwd()
const browser = await chromium.launch({ executablePath: process.env.ORCA_FIXTURES_BROWSER, headless: true })
const errors = []
const context = await browser.newContext({
  viewport: { width: 900, height: 540 },
  recordVideo: { dir: root, size: { width: 900, height: 540 } },
  reducedMotion: 'reduce'
})
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
const selector = 'button[aria-label="View image: very_long_icon_filename_example.svg"]'
async function sample() {
  return page.evaluate(async selector => {
    const button = document.querySelector(selector)
    const scroll = document.querySelector('[data-native-chat-scroll]')
    const message = document.querySelector('[data-fixture-message]')
    const samples = []
    for (let n = 0; n < 120; n++) {
      await new Promise(requestAnimationFrame)
      const rect = button.getBoundingClientRect()
      samples.push({ height: rect.height, width: rect.width, bottom: rect.bottom - scroll.getBoundingClientRect().top, loaded: Boolean(button.querySelector('img')), scrollTop: scroll.scrollTop, messageHeight: message.getBoundingClientRect().height })
    }
    return samples
  }, selector)
}
function summarize(samples) {
  return {
    minHeight: Math.min(...samples.map(s => s.height)),
    maxHeight: Math.max(...samples.map(s => s.height)),
    transitions: samples.slice(1).filter((s,i) => s.loaded !== samples[i].loaded).length,
    minMessageHeight: Math.min(...samples.map(s => s.messageHeight)),
    maxMessageHeight: Math.max(...samples.map(s => s.messageHeight)),
    last: samples.at(-1)
  }
}
try {
  await page.goto('http://127.0.0.1:5197/fixtures.html?id=native-chat/media/images/NativeChatMarkdownImageVisibility:longFilename&theme=dark')
  await page.locator('html[data-fixture-state="ready"]').waitFor({ timeout: 60000 })
  await page.locator(selector + ' img').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForFunction(selector => {
    const image = document.querySelector(selector + ' img')
    return image?.complete && image.naturalWidth === 40 && image.naturalHeight === 40
  }, selector)
  await page.screenshot({ path: `${root}/orca67156-${prefix}-loaded.png` })
  const loaded = await page.locator(selector).boundingBox()
  await page.evaluate(selector => {
    const button = document.querySelector(selector)
    const scroll = document.querySelector('[data-native-chat-scroll]')
    scroll.scrollTop += button.getBoundingClientRect().bottom - scroll.getBoundingClientRect().top + 160
  }, selector)
  const samples = await sample()
  await page.screenshot({ path: `${root}/orca67156-${prefix}-boundary.png` })
  const result = { prefix, loaded, observed: summarize(samples), samples, errors }
  if (prefix === 'baseline') {
    await page.addStyleTag({ content: 'button[aria-label="View image: very_long_icon_filename_example.svg"] { overflow: hidden; }' })
    result.overflowHiddenProbe = summarize(await sample())
    await page.screenshot({ path: `${root}/orca67156-overflow-probe.png` })
  }
  await writeFile(`${root}/orca67156-${prefix}-observations.json`, JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ prefix, loaded, observed: result.observed, overflowHiddenProbe: result.overflowHiddenProbe, errors }))
  if (errors.length) throw new Error(errors.join('\n'))
  if (prefix === 'baseline' && !(result.observed.transitions >= 4 && result.observed.maxHeight - result.observed.minHeight > 20)) {
    throw new Error('The real unchanged component did not reproduce repeated geometry oscillation')
  }
} finally {
  await context.close()
  const video = page.video()
  if (video) await video.saveAs(`${root}/orca67156-${prefix}-scroll.webm`)
  await browser.close()
}
