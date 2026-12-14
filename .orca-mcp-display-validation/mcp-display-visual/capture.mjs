import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, resolve, extname } from 'node:path'

const root = resolve(process.env.ORCA_MCP_REPLAY_ROOT ?? join(import.meta.dirname, '../../orca-next-mcp-display'))
const require = createRequire(join(root, 'package.json'))
const { chromium } = require('playwright-core')
const electron = require('electron')
const { PNG } = require('pngjs')
const folder = join(import.meta.dirname, 'built')
const output = join(import.meta.dirname, 'evidence')
await mkdir(output, {recursive:true})
const mime = {'.js':'text/javascript','.html':'text/html','.css':'text/css','.woff2':'font/woff2'}
const server = createServer(async (request,response) => {
  const pathname = decodeURIComponent(new URL(request.url,'http://127.0.0.1').pathname)
  const file = resolve(folder, `.${pathname}`)
  if (!file.startsWith(`${folder}/`)) {response.writeHead(404);response.end();return}
  try { response.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}); response.end(await readFile(file)) }
  catch {response.writeHead(404);response.end()}
})
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
const port=server.address().port
const captures=[]
try {
  for (const [mode,label] of [['baseline','before'],['fixed','after']]) {
    const url=`http://127.0.0.1:${port}/${mode}/index.html`
    const child=spawn(electron,[join(import.meta.dirname,'electron.cjs')],{
      env:{...process.env,ORCA_BACKGROUND_LAUNCH:'1',ORCA_MCP_FIXTURE_URL:url,ORCA_MCP_FIXTURE_ISOLATED_DISPLAY:'1'},stdio:['ignore','pipe','pipe']
    })
    let logs=''
    let browser
    let page
    const states = []
    const pageErrors=[]
    try {
      const endpoint=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Electron CDP startup exceeded 45 seconds')),45000)
      const consume=chunk=>{
        logs+=String(chunk)
        const match=logs.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if(match){clearTimeout(timer);resolve(match[1])}
      }
      child.stdout.on('data',consume);child.stderr.on('data',consume)
      child.once('exit',(code)=>{clearTimeout(timer);reject(Error(`Electron exited ${code}: ${logs}`))})
      })
      browser=await chromium.connectOverCDP(endpoint)
      const context=browser.contexts()[0]
      page=context.pages()[0]
      if(!page)page=await context.waitForEvent('page')
      await page.waitForURL(url)
      page.on('pageerror',error=>pageErrors.push(error.message))
      page.on('console',message=>{if(message.type()==='error')pageErrors.push(message.text())})
      await page.setViewportSize({width:1200,height:900})
      const record = async (stage) => {
        const observed = await page.evaluate(() => window.displayFixture.snapshot())
        const frames = await page.locator('iframe').count()
        states.push({stage, observed, frames})
        return { observed, frames }
      }
      const ready = async (count) => {
        await page.waitForFunction((count) => document.querySelectorAll('iframe').length === count, count)
        for (const frame of page.frames().filter(frame => frame !== page.mainFrame())) {
          await frame.locator('#status').filter({hasText:'Ready: interactive ticket'}).waitFor()
        }
      }
      const capture = async (name) => {
        const png=await page.screenshot({path:join(output,`${name}.png`)})
        const decoded=PNG.sync.read(png)
        assert.equal(decoded.width,1200);assert.equal(decoded.height,900);assert.ok(png.length>8192)
        return png.length
      }
      await page.locator('.request').waitFor()
      let bytes
      if (mode === 'baseline') {
        await ready(3)
        const before = await record('automatic cards despite disabled preference')
        assert.equal(before.observed.reads.length, 3)
        bytes = await capture('before')
      } else {
        await page.getByRole('button',{name:'Show app',exact:true}).nth(2).waitFor()
        const collapsed = await record('disabled preference')
        assert.equal(collapsed.frames, 0)
        assert.equal(collapsed.observed.reads.length, 0)
        assert.equal(await page.getByRole('button',{name:'Show app',exact:true}).count(), 3)
        bytes = await capture('after')
        await page.getByRole('button',{name:'Show app',exact:true}).first().click()
        await ready(1)
        const firstFrame = await page.locator('iframe').getAttribute('name')
        assert.equal((await record('one explicit app')).observed.reads.length, 1)
        await capture('manual-open')
        await page.getByRole('button',{name:'Hide app',exact:true}).click()
        await page.waitForFunction(() => document.querySelectorAll('iframe').length === 0)
        await page.getByRole('button',{name:'Show app',exact:true}).first().click()
        await ready(1)
        const reopenedFrame = await page.locator('iframe').getAttribute('name')
        assert.notEqual(reopenedFrame, firstFrame)
        // Cross the production host's two-second teardown bound before checking the reopened frame.
        await page.waitForTimeout(2_200)
        await ready(1)
        assert.equal(await page.locator('iframe').getAttribute('name'), reopenedFrame)
        assert.equal((await record('reopened after old teardown')).observed.reads.length, 1)
        const preference = page.getByRole('switch',{name:'Show MCP Apps automatically',exact:true})
        await preference.click()
        await ready(3)
        const enabled = await record('automatic display enabled')
        assert.equal(enabled.observed.settings.nativeChatMcpAppsAutoShow, true)
        assert.equal(enabled.observed.reads.length, 3)
        await preference.click()
        await ready(1)
        const disabled = await record('disabled again; explicit app stays open')
        assert.equal(disabled.observed.settings.nativeChatMcpAppsAutoShow, false)
        assert.equal(disabled.observed.reads.length, 3)
        assert.equal(await page.locator('iframe').getAttribute('name'), reopenedFrame)
        await page.getByRole('button',{name:'Hide app',exact:true}).click()
        await page.waitForFunction(() => document.querySelectorAll('iframe').length === 0)
        assert.equal((await record('explicit app hidden')).observed.reads.length, 3)
        await page.evaluate(() => window.displayFixture.updateSettings({nativeChatMcpAppsAutoShow:undefined}))
        await ready(2)
        assert.equal((await record('absent preference retains automatic display')).observed.reads.length, 3)
      }
      for (const frame of await page.locator('iframe').all()) {
        assert.equal(await frame.getAttribute('sandbox'),'allow-scripts allow-forms')
      }
      assert.deepEqual(pageErrors,[])
      captures.push({mode,components:['NativeChatMcpApps','NativeChatMcpAppFrame','ChatTurnActivitySetting'],viewport:page.viewportSize(),bytes,states,pageErrors})
    } catch (error) {
      await writeFile(join(output,`${label}-failure.json`),JSON.stringify({error:String(error),states,pageErrors},null,2))
      if(page)await page.screenshot({path:join(output,`${label}-failed.png`)}).catch(()=>{})
      throw error
    } finally {
      await writeFile(join(output,`${label}-electron.log`),logs)
      if(browser)await browser.close()
      child.kill('SIGTERM')
    }
  }
} finally {await new Promise(resolve=>server.close(resolve))}
await writeFile(join(output,'capture.json'),`${JSON.stringify({captures},null,2)}\n`)
console.log(JSON.stringify({captures},null,2))
