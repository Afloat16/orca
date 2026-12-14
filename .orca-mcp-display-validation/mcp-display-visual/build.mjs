import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve, extname } from 'node:path'

const root = resolve(process.env.ORCA_MCP_REPLAY_ROOT ?? join(import.meta.dirname, '../../orca-next-mcp-display'))
const require = createRequire(join(root, 'package.json'))
const { build } = require('esbuild')
const { compile } = require('@tailwindcss/node')
const baseline = 'b86d1f4b342ed385e44714a9edd43e46d43cd761'
const renderer = join(root, 'src/renderer/src')
const sdk = join(import.meta.dirname, '../sdk/node_modules/ext-apps-v1/dist/src/app.js')
const builtApp = await build({
  entryPoints: [join(import.meta.dirname, 'app.ts')], bundle: true, write: false, format: 'esm', target: 'chrome130',
  alias: { '@modelcontextprotocol/ext-apps': sdk }, logLevel: 'warning'
})
const appCode = builtApp.outputFiles[0].text.replaceAll('</script', '<\\/script')
const appHtml = '<!doctype html><html><head><style>body{margin:0;padding:20px;background:#191919;color:#eee;font:14px system-ui}h2{font-size:18px;margin:0 0 8px}p{line-height:1.5}small{color:#aaa}</style></head><body><h2>Fictional issue details</h2><p id="status">Connecting…</p><p>Acceptance criteria, review notes and the next action are available in this interactive tool result.</p><small>Seeded data · no external account or service</small><script type="module">' + appCode + '</script></body></html>'
const translate = 'export const translate=(_key,fallback,values={})=>fallback.replace(/{{(\\w+)}}/g,(_,key)=>String(values[key]??""));'
const stubs = new Map([
  [join(renderer, 'app-shell/chrome/app-window-chrome'), 'export const hasCustomTitleBar=false;export const hasMacTrafficLights=false;'],
  [join(renderer, 'i18n/use-translate'), translate + 'export const useTranslate=()=>translate;'],
  [join(renderer, 'i18n/i18n'), translate + 'export const i18n={language:"en",store:{on(){}}};'],
  [join(renderer, 'i18n/localized-catalog'), 'export const createLocalizedCatalog=builder=>builder;'],
  [join(renderer, 'lib/browser/navigation/http-link-routing'), 'export function openOwnedHttpLink(){throw Error("Unused link fixture port")}'],
  [join(renderer, 'app-shell/platform/web-client-location'), 'export const isWebClientLocation=()=>true;'],
  [join(renderer, 'runtime/native-chat/requests/structured-agent-session-call'), 'export const callStructuredAgentSession=(...args)=>window.fixtureCall(...args);']
])
const originals = new Set([
  'src/renderer/src/components/native-chat/mcp-apps/NativeChatMcpApps.tsx',
  'src/renderer/src/components/settings/chat/ChatTurnActivitySetting.tsx',
  'src/renderer/src/components/settings/chat/chat-turn-activity-search.ts',
  'src/shared/native-chat/settings/native-chat-appearance-settings.ts'
])
const fixtureAliases = {
  '@orca-fixture/apps': 'components/native-chat/mcp-apps/NativeChatMcpApps.tsx',
  '@orca-fixture/owner': 'components/native-chat/media/visuals/native-chat-visual-owner.tsx',
  '@orca-fixture/settings': 'components/settings/chat/ChatTurnActivitySetting.tsx'
}
for (const mode of ['baseline', 'fixed']) {
  const out = join(import.meta.dirname, 'built', mode)
  await mkdir(out, { recursive: true })
  const bundle = await build({
    entryPoints: [join(import.meta.dirname, 'entry.tsx')], outfile: join(out, 'entry.js'), bundle: true, format: 'esm', target: 'chrome130', jsx: 'automatic',
    nodePaths: [join(root, 'node_modules')], metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'fixture-ports', setup(builder) {
      builder.onResolve({filter: /.*/}, args => {
        if (fixtureAliases[args.path]) return { path: join(renderer, fixtureAliases[args.path]) }
        if (args.path === '@orca-fixture/app-html') return { path: args.path, namespace: 'fixture' }
        const local = args.path.startsWith('@/') ? join(renderer, args.path.slice(2)) : args.path.startsWith('.') ? resolve(args.resolveDir, args.path) : null
        if (local === join(renderer, 'store/index') || local === join(renderer, 'store/retained-views/app-state-view')) return { path: join(import.meta.dirname, 'store.ts') }
        if (local && stubs.has(local)) return { path: local, namespace: 'fixture' }
        if (args.path.endsWith('/use-webview-drag-passthrough-active')) return { path: 'inactive-drag', namespace: 'fixture' }
        if (args.path.endsWith('/use-native-chat-tab-owner')) return { path: 'unused-tab', namespace: 'fixture' }
        if (args.path === './mcp-app-frame-extras') return { path: 'unused-extras', namespace: 'fixture' }
        if (args.path === './native-chat-mcp-app-chat') return { path: 'unused-chat', namespace: 'fixture' }
        if (args.path.startsWith('@/')) {
          const file = [local, ...['.ts', '.tsx', '.js', '.jsx'].map(ext => local + ext), join(local, 'index.ts'), join(local, 'index.tsx')].find(path => existsSync(path) && extname(path))
          if (!file) throw new Error('Unresolved production module: ' + local)
          return { path: file }
        }
      })
      builder.onLoad({filter: /.*/,namespace:'fixture'}, args => ({
        contents: stubs.get(args.path) ?? ({
          '@orca-fixture/app-html': 'export default ' + JSON.stringify(appHtml),
          'inactive-drag': 'export const useWebviewDragPassthroughActive=()=>false;',
          'unused-tab': 'export const useNativeChatTabOwnerWorktreeId=()=>"fixture-workspace";',
          'unused-extras': 'export const MCP_APP_FULLSCREEN_SUPPORTED=false;export const createMcpAppFrameExtras=()=>({});',
          'unused-chat': 'import {createContext} from "react";export const NativeChatMcpAppChatContext=createContext(null);'
        }[args.path]), loader:'js', resolveDir:root
      }))
      if (mode === 'baseline') builder.onLoad({filter:/\.[jt]sx?$/}, args => {
        const relative = args.path.slice(root.length + 1)
        return originals.has(relative) ? { contents:execFileSync('git',['show',baseline + ':' + relative],{cwd:root,encoding:'utf8'}), loader:args.path.endsWith('tsx')?'tsx':'ts', resolveDir:dirname(args.path) } : undefined
      })
    }}], logLevel:'warning'
  })
  const candidates = new Set()
  for (const name of Object.keys(bundle.metafile.inputs)) {
    if (name.startsWith('fixture:')) continue
    try {
      const text = await readFile(resolve(name), 'utf8')
      for (const match of text.matchAll(/[A-Za-z_!][A-Za-z0-9_:[\]().%#/'!>-]*/g)) candidates.add(match[0])
    } catch {}
  }
  const mainCss = join(renderer, 'assets/main.css')
  const compiler = await compile(await readFile(mainCss,'utf8'), { base:dirname(mainCss), onDependency:()=>{} })
  const css = compiler.build([...candidates])
  await writeFile(join(out,'main.css'),css)
  await cp(join(renderer,'assets/fonts'),join(out,'fonts'),{recursive:true})
  await writeFile(join(out,'index.html'), '<!doctype html><html class="dark"><head><link rel="stylesheet" href="main.css"><style>body{margin:0;background:var(--background);color:var(--foreground);font-family:var(--font-sans)}main{max-width:1080px;margin:24px auto}header h1{font-size:24px;font-weight:600}header p{margin:8px 0 22px;color:var(--muted-foreground);font-size:13px}aside{max-width:720px;margin:16px 0 28px}article{max-width:720px;line-height:1.5}.request{margin:18px 0;background:var(--muted);border-radius:12px;padding:12px}.answer{margin:20px 0;font-size:15px}</style></head><body><div id="root"></div><script type="module" src="entry.js"></script></body></html>')
  console.log(JSON.stringify({mode,out,cssBytes:css.length,productionComponents:['NativeChatMcpApps','NativeChatMcpAppFrame','ChatTurnActivitySetting'],appSdk:'1.7.5'}))
}
