import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, resolve, extname } from 'node:path'

const root = resolve(process.env.ORCA_CALENDAR_REPLAY_ROOT ?? join(import.meta.dirname, '../../orca-next'))
const require = createRequire(join(root, 'package.json'))
const { chromium } = require('playwright-core')
const electron = require('electron')
const { PNG } = require('pngjs')
const folder = join(import.meta.dirname, 'built')
const output = join(import.meta.dirname, 'evidence')
await mkdir(output, {recursive:true})
const mime = {'.js':'text/javascript','.html':'text/html','.css':'text/css'}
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
      env:{...process.env,ORCA_BACKGROUND_LAUNCH:'1',ORCA_CALENDAR_FIXTURE_URL:url},stdio:['ignore','pipe','pipe']
    })
    let logs=''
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
    let browser
    try {
      browser=await chromium.connectOverCDP(endpoint)
      const context=browser.contexts()[0]
      let page=context.pages()[0]
      if(!page)page=await context.waitForEvent('page')
      await page.waitForURL(url)
      const pageErrors=[]
      page.on('pageerror',error=>pageErrors.push(error.message))
      page.on('console',message=>{if(message.type()==='error')pageErrors.push(message.text())})
      await page.setViewportSize({width:960,height:720})
      await page.locator('body[data-ready="true"]').waitFor()
      await page.evaluate(async()=>{
        await document.fonts.ready
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      })
      const observed=await page.evaluate(()=>window.calendarProof)
      assert.equal(observed.unknown.length,mode==='baseline'?0:1)
      if(mode==='fixed')assert.match(observed.output,/Unknown: sam@example\.test.*they may be busy\./)
      assert.deepEqual(pageErrors,[])
      assert.deepEqual(page.viewportSize(),{width:960,height:720})
      const dimensions=await page.evaluate(()=>({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}))
      assert.ok(dimensions.width<=960,'Terminal should not overflow horizontally')
      assert.ok(dimensions.height<=720,'Terminal should fit in the screenshot')
      const png=await page.screenshot({path:join(output,`${label}.png`)})
      const decoded=PNG.sync.read(png)
      assert.equal(decoded.width,960);assert.equal(decoded.height,720);assert.ok(png.length>8192)
      captures.push({mode,production:'suggestCalendarTime + formatCalendarSuggest',renderer:'@xterm/xterm',viewport:page.viewportSize(),bytes:png.length,observed,pageErrors})
      await writeFile(join(output,`${label}-electron.log`),logs)
      console.log(`CALENDAR_PNG_BASE64_${label.toUpperCase()}`)
      for(const chunk of png.toString('base64').match(/.{1,120}/g))console.log(chunk)
      console.log(`CALENDAR_PNG_BASE64_${label.toUpperCase()}_END`)
    } finally {
      if(browser)await browser.close()
      child.kill('SIGTERM')
    }
  }
} finally {await new Promise(resolve=>server.close(resolve))}
await writeFile(join(output,'capture.json'),`${JSON.stringify({captures},null,2)}\n`)
console.log(JSON.stringify({captures},null,2))
