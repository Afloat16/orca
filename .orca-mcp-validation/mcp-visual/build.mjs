import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
const root = resolve(process.env.ORCA_MCP_REPLAY_ROOT ?? join(import.meta.dirname, '../../orca-next'))
const require = createRequire(join(root, 'package.json'))
const { build } = require('esbuild')
const { compile } = require('@tailwindcss/node')
const baseline = '0e1c9341d879a778cd1dacd2be69f1cb47b08205'
const renderer = join(root, 'src/renderer/src')
const host = join(renderer, 'components/native-chat/mcp-apps/mcp-app-host.ts')
const sdk = join(import.meta.dirname, '../sdk/node_modules/ext-apps-v1/dist/src/app.js')
const builtApp = await build({
  entryPoints: [join(import.meta.dirname, 'app.ts')], bundle: true, write: false, format: 'esm', target: 'chrome130',
  alias: { '@modelcontextprotocol/ext-apps': sdk }, logLevel: 'warning'
})
const appCode = builtApp.outputFiles[0].text.replaceAll('</script', '<\\/script')
const appHtml = `<!doctype html><html><head><style>
body{margin:0;padding:22px;background:#191919;color:#eeeeee;font:14px system-ui}h2{font-size:18px;margin:0 0 12px}p{line-height:1.5}button{background:#343434;color:inherit;border:1px solid #626262;border-radius:6px;padding:8px 12px;margin-right:8px}button:disabled{opacity:.5}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#402323;border:1px solid #a85858;padding:12px;border-radius:6px;font-size:12px}small{color:#aaa}
</style></head><body><h2>Local SDK cancellation fixture</h2><p id="status">Connecting…</p><button id="start">Run delayed request</button><button id="cancel" disabled>Cancel request</button><pre id="error" hidden></pre><p><small>No account, credential, or external MCP service is used.</small></p><script type="module">${appCode}</script></body></html>`
const stubs = new Map([
  ['@/app-shell/chrome/app-window-chrome', 'export const hasCustomTitleBar=false;export const hasMacTrafficLights=false;'],
  ['@/store/index', 'export const useAppStore=selector=>selector({isFullScreen:false});'],
  ['@/i18n/use-translate', 'export const useTranslate=()=> (_key,fallback,values={})=>fallback.replace(/{{(\\w+)}}/g,(_,key)=>String(values[key]??""));'],
  ['@/lib/browser/navigation/http-link-routing', 'export function openOwnedHttpLink(){throw Error("Unused link fixture port")}'],
  ['@/app-shell/platform/web-client-location', 'export const isWebClientLocation=()=>true;'],
  ['@/runtime/native-chat/requests/structured-agent-session-call', 'export const callStructuredAgentSession=(...args)=>window.fixtureCall(...args);']
])
for (const mode of ['baseline', 'fixed']) {
  const out = join(import.meta.dirname, 'built', mode)
  await mkdir(out, { recursive: true })
  await build({
    entryPoints: [join(import.meta.dirname, 'entry.tsx')], outfile: join(out, 'entry.js'), bundle: true, format: 'esm', target: 'chrome130', jsx: 'automatic',
    nodePaths: [join(root, 'node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'fixture-ports', setup(builder) {
      builder.onResolve({filter: /.*/}, args => {
        if (stubs.has(args.path)) return { path: args.path, namespace: 'fixture' }
        if (args.path === '@orca-fixture/app-html') return { path: args.path, namespace: 'fixture' }
        if (args.path === '@orca-fixture/component') return { path: join(renderer, 'components/native-chat/mcp-apps/NativeChatMcpAppFrame.tsx') }
        if (args.path.endsWith('/use-webview-drag-passthrough-active')) return { path: 'inactive-drag', namespace: 'fixture' }
        if (args.path === './mcp-app-frame-extras') return { path: 'unused-extras', namespace: 'fixture' }
        if (args.path === './native-chat-mcp-app-chat') return { path: 'unused-chat', namespace: 'fixture' }
        if (args.path.startsWith('@/')) return { path: join(renderer, args.path.slice(2)) + (args.path.endsWith('confirmation-dialog-context') || args.path.endsWith('class-names') ? '.ts' : '.tsx') }
      })
      builder.onLoad({filter: /.*/,namespace:'fixture'}, args => ({
        contents: stubs.get(args.path) ?? ({
          '@orca-fixture/app-html': `export default ${JSON.stringify(appHtml)}`,
          'inactive-drag': 'export const useWebviewDragPassthroughActive=()=>false;',
          'unused-extras': 'export const MCP_APP_FULLSCREEN_SUPPORTED=false;export const createMcpAppFrameExtras=()=>({});',
          'unused-chat': 'import {createContext} from "react";export const NativeChatMcpAppChatContext=createContext(null);'
        }[args.path]), loader:'js', resolveDir:root
      }))
      if (mode === 'baseline') builder.onLoad({filter:/mcp-app-host\.ts$/}, args => args.path === host ? ({
        contents:execFileSync('git',['show',`${baseline}:src/renderer/src/components/native-chat/mcp-apps/mcp-app-host.ts`],{cwd:root,encoding:'utf8'}), loader:'ts', resolveDir:dirname(host)
      }) : undefined)
    }}], logLevel:'warning'
  })
  const mainCss = join(renderer, 'assets/main.css')
  const compiler = await compile(await readFile(mainCss,'utf8'), { base:dirname(mainCss), onDependency:()=>{} })
  const css = compiler.build(['w-full','h-full','size-full','overflow-hidden','block','border-0','bg-transparent','static!','m-0','p-0','text-inherit','box-content','rounded-lg','border','border-border'])
  await writeFile(join(out,'main.css'),css)
  await cp(join(renderer,'assets/fonts'),join(out,'fonts'),{recursive:true})
  await writeFile(join(out,'index.html'),`<!doctype html><html class="dark"><head><link rel="stylesheet" href="main.css"><style>body{margin:0;background:var(--background);color:var(--foreground);font-family:var(--font-sans)}main{max-width:860px;margin:28px auto}h1{font-size:24px;font-weight:600;margin-bottom:8px}main>p{margin:10px 0 20px;color:var(--muted-foreground);font-size:14px}.scope{line-height:1.5}</style></head><body><div id="root"></div><script type="module" src="entry.js"></script></body></html>`)
  console.log(JSON.stringify({mode,out,cssBytes:css.length,productionComponent:'NativeChatMcpAppFrame',appSdk:'1.7.5'}))
}
