const path = require('node:path');
const pty = require(path.join(process.env.RUNNER_TEMP, 'orca-pty-probe/node_modules/node-pty'));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function trial(useConptyDll, delay) {
  const start = performance.now();
  const child = pty.spawn('powershell.exe', ['-NoLogo', '-NoProfile'], {
    name: 'xterm-256color', cols: 80, rows: 24,
    env: process.env, useConptyDll,
  });
  let output = '';
  let exit = null;
  let firstDataMs = null;
  let firstDataBytes = null;
  child.onData(data => {
    if (firstDataMs === null) {
      firstDataMs = performance.now() - start;
      firstDataBytes = Buffer.byteLength(data);
    }
    output += data;
  });
  child.onExit(value => { exit = value.exitCode; });
  const spawned = performance.now() - start;
  await pause(delay);
  const written = performance.now() - start;
  child.write('\x03');
  await pause(2000);
  if (exit === null) child.write("[Console]::WriteLine('PROBE'+'-ALIVE')\r");
  const end = performance.now() + 10000;
  while (exit === null && !output.includes('PROBE-ALIVE') && performance.now() < end) await pause(50);
  console.log(JSON.stringify({ variant: 'node-pty-1.1.0', useConptyDll, delay_ms: delay,
    spawned_ms: spawned, write_ms: written, first_data_ms: firstDataMs,
    first_data_bytes: firstDataBytes, alive: output.includes('PROBE-ALIVE'), exit,
    bytes: Buffer.byteLength(output), tail: output.slice(-200) }));
  try { child.kill(); } catch {}
  await pause(200);
}

(async () => {
  for (const bundled of [false, true]) {
    for (const delay of [0, 50]) await trial(bundled, delay);
  }
})().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
