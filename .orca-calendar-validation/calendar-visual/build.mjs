import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

const root = resolve(process.env.ORCA_CALENDAR_REPLAY_ROOT ?? join(import.meta.dirname, '../../orca-next'))
const require = createRequire(join(root, 'package.json'))
const { build } = require('esbuild')
const source = 'src/main/google/google-calendar-free-time.ts'
const formatter = 'src/cli/google/google-write-format.ts'
const baseline = '0e1c9341d879a778cd1dacd2be69f1cb47b08205'
const fixed = '63fa62caa6e042014969f433e195b702142804fb'
const reports = []
assert.equal(execFileSync('git', ['show', `${baseline}:${formatter}`], { cwd: root, encoding: 'utf8' }),
  execFileSync('git', ['show', `${fixed}:${formatter}`], { cwd: root, encoding: 'utf8' }), 'CLI formatter changed between comparison revisions')
for (const [mode, revision] of [['baseline', baseline], ['fixed', fixed]]) {
  const out = join(import.meta.dirname, 'built', mode)
  await mkdir(out, { recursive: true })
  const executable = join(out, 'production-output.cjs')
  await build({
    entryPoints: [join(import.meta.dirname, 'production-output.ts')], outfile: executable,
    bundle: true, platform: 'node', format: 'cjs', target: 'node24', packages: 'external',
    nodePaths: [join(root, 'node_modules')], logLevel: 'warning',
    plugins: [{ name: 'published-calendar-code', setup(builder) {
      builder.onResolve({ filter: /^@orca-fixture\// }, args => ({ path: join(root, args.path === '@orca-fixture/calendar' ? source : formatter) }))
      builder.onLoad({ filter: /google-calendar-free-time\.ts$/ }, args => ({
        contents: execFileSync('git', ['show', `${revision}:${source}`], { cwd: root, encoding: 'utf8' }),
        loader: 'ts', resolveDir: dirname(args.path)
      }))
    }}]
  })
  const observed = JSON.parse(execFileSync(process.execPath, [executable], { cwd: root,
    env: { ...process.env, NODE_PATH: join(root, 'node_modules'), ORCA_BACKGROUND_LAUNCH: '1' }, encoding: 'utf8' }))
  if (mode === 'baseline') {
    assert.deepEqual(observed.unknown, [])
    assert.doesNotMatch(observed.output, /Unknown:/)
  } else {
    assert.deepEqual(observed.unknown, [{ email: 'sam@example.test', reason: "Google couldn't share their availability" }])
    assert.match(observed.output, /Unknown: sam@example\.test/)
    assert.match(observed.output, /they may be busy\./)
  }
  await writeFile(join(out, 'output.json'), `${JSON.stringify({ ...observed, sourceRevision: revision }, null, 2)}\n`)
  await writeFile(join(out, 'output.txt'), `${observed.output}\n`)
  await build({
    entryPoints: [join(import.meta.dirname, 'terminal.ts')], outfile: join(out, 'terminal.js'),
    bundle: true, platform: 'browser', format: 'esm', target: 'chrome130',
    nodePaths: [join(root, 'node_modules')], logLevel: 'warning',
    plugins: [{ name: 'actual-stdout', setup(builder) {
      builder.onResolve({ filter: /^@orca-fixture\/output$/ }, () => ({ path: 'output', namespace: 'fixture' }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export default ${JSON.stringify(observed)}`, loader: 'js' }))
    }}]
  })
  await writeFile(join(out, 'xterm.css'), await readFile(join(root, 'node_modules/@xterm/xterm/css/xterm.css')))
  await writeFile(join(out, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="xterm.css"><style>body{margin:0;background:#161616;color:#eee;font-family:system-ui}main{margin:24px}h1{font-size:23px;margin:0 0 10px}p{font-size:14px;line-height:1.5;color:#ccc}#terminal{padding:16px;border:1px solid #555;border-radius:8px;background:black;margin:22px 0}.scope{max-width:900px}</style></head><body><main><h1>Calendar availability — actual CLI output</h1><p>Production response parser, scheduling function and formatter · seeded free/busy error</p><div id="terminal"></div><p class="scope">Local fixture: errors: [{}] for sam@example.test; clock fixed at 2026-11-03 09:00 UTC. No Google account or external request. Terminal rendering uses the project's xterm package.</p></main><script type="module" src="terminal.js"></script></body></html>`)
  reports.push({ mode, revision, ...observed })
}
assert.deepEqual(reports[0].slots, reports[1].slots, 'The candidate slots should not change')
await writeFile(join(import.meta.dirname, 'built', 'report.json'), `${JSON.stringify(reports, null, 2)}\n`)
console.log(JSON.stringify(reports, null, 2))
