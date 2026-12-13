import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(join(process.cwd(), 'package.json'))
const { chromium } = require('playwright')
const evidence = process.env.RUNNER_TEMP
const before = JSON.parse(await readFile(join(evidence, 'fork-list-before.json'), 'utf8'))
const after = JSON.parse(await readFile(join(evidence, 'fork-list-after.json'), 'utf8'))
const { forkOf, ...fork } = after.fork
if (forkOf !== before.source.id || JSON.stringify(fork) !== JSON.stringify(before.fork)) {
  throw new Error('The fork listing changed beyond its source address')
}
if (JSON.stringify(after.source) !== JSON.stringify(before.source)) {
  throw new Error('The source chat listing changed')
}
const marker = `  (fork of chat:${forkOf})`
if (after.text.replace(marker, '') !== before.text) {
  throw new Error('CLI output changed beyond the fork marker')
}
console.log('Before/after evidence: only the forkOf field and CLI source marker changed.')

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage']
})
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 390 }, deviceScaleFactor: 1 })
  for (const [name, captured] of [['before', before], ['after', after]]) {
    await page.setContent('<html><head><style>body{margin:0;padding:28px;background:#15191e;color:#f2f4f7;font:17px/1.55 monospace}h1{font:600 18px/1.5 sans-serif;margin:0 0 16px;color:#c2d3e8}pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body><h1></h1><pre></pre></body></html>')
    await page.locator('h1').evaluate((el, title) => { el.textContent = title }, `${name === 'before' ? 'Before' : 'After'} — actual CLI output from a seeded SQLite fork`)
    await page.locator('pre').evaluate((el, output) => { el.textContent = output }, '$ orca bot chats --bot "Release helper" --all\n\n' + captured.text)
    await page.screenshot({ path: join(evidence, `fork-list-${name}.png`), fullPage: true })
  }
} finally {
  await browser.close()
}
