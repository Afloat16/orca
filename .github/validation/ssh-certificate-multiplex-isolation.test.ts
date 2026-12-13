import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { parseSshGOutput } from '../config/ssh-g-config-resolution'
import { createSystemSshVerifiedHostKey } from '../host-keys/system-ssh-verified-host-key'
import { buildSshArgs, getOrcaControlSocketPath } from './system-ssh-args'
import { findSystemSsh } from './system-ssh-binary'

// Configuration-only proof: ssh -G parses real arguments without opening any connection.
const cleanups: (() => Promise<unknown>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
  cleanups.length = 0
  vi.unstubAllEnvs()
})

async function command(program: string, args: string[]): Promise<string> {
  const result = await runProcess({ program, args, timeoutMs: 10_000 })
  if (result.code !== 0 || result.timedOut) throw new Error(result.stderr)
  return result.stdout
}

async function fixture(userMaster: boolean) {
  const ssh = findSystemSsh()
  if (!ssh) throw new Error('An actual OpenSSH client is required')
  const directory = await mkdtemp(join(process.env.RUNNER_TEMP ?? tmpdir(), 'ocm-'))
  cleanups.push(() => rm(directory, { recursive: true, force: true }))
  vi.stubEnv('XDG_RUNTIME_DIR', directory)
  const config = join(directory, 'config')
  const externalPath = join(directory, 'external-%C').replaceAll('\\', '/')
  await writeFile(config, [
    'Host pin-fixture',
    '  HostName 127.0.0.1',
    '  Port 2222',
    '  User fixture',
    `  ControlMaster ${userMaster ? 'auto' : 'no'}`,
    `  ControlPath "${userMaster ? externalPath : 'none'}"`,
    '  ControlPersist 60',
    ''
  ].join('\n'))
  const resolvedConfig = parseSshGOutput(await command(ssh, ['-G', '-F', config, '--', 'pin-fixture']))
  const target: SshTarget = {
    id: 'certificate-pin-fixture', label: 'pin-fixture', source: 'ssh-config',
    configHost: 'pin-fixture', host: '127.0.0.1', port: 2222, username: 'fixture'
  }
  const pins = []
  for (const name of ['accepted-key', 'other-accepted-key']) {
    const key = join(directory, name)
    await command(join(dirname(ssh), 'ssh-keygen'), ['-q', '-t', 'ed25519', '-N', '', '-f', key])
    const encoded = (await readFile(`${key}.pub`, 'utf8')).trim().split(/\s+/)[1]
    const pin = await createSystemSshVerifiedHostKey({ host: '127.0.0.1', port: 2222, key: Buffer.from(encoded, 'base64') })
    cleanups.push(pin.dispose)
    pins.push(pin)
  }
  const options = { configFile: config, resolvedConfig, nonInteractive: true, verifiedHostKey: pins[0].options }
  const effective = async (args: string[]) => parseSshGOutput(await command(ssh, ['-G', ...args]))
  return { target, options, pins, effective, resolvedConfig }
}

describe('a verified host key owns its OpenSSH multiplexing context', () => {
  it.each(['user-configured master', 'unresolved alias', 'suppressed Orca master'] as const)(
    'disables external connection reuse for %s', async (reason) => {
      const f = await fixture(true)
      const options = {
        ...f.options,
        ...(reason === 'unresolved alias' ? { resolvedConfig: undefined } : {}),
        ...(reason === 'suppressed Orca master' ? { suppressOrcaControlMaster: true } : {})
      }
      expect(f.resolvedConfig.controlMaster).toBe('auto')
      expect(f.resolvedConfig.controlPath).toContain('external-')
      expect(getOrcaControlSocketPath(f.target, options)).toBeNull()
      const args = buildSshArgs(f.target, options)
      const resolved = await f.effective(args)
      expect(args.slice(args.indexOf('-S'), args.indexOf('-S') + 2)).toEqual(['-S', 'none'])
      expect(resolved.controlPath).toBeUndefined()
      expect(resolved.strictHostKeyChecking).toBe('true')
      expect(resolved.userKnownHostsFiles).toEqual([f.pins[0].options.file.replaceAll('\\', '/')])
      console.log(JSON.stringify({ reason, controlPath: resolved.controlPath ?? null, strictHostKeyChecking: resolved.strictHostKeyChecking }))
    }
  )

  it('preserves user multiplexing when no per-attempt host-key pin is supplied', async () => {
    const f = await fixture(true)
    const args = buildSshArgs(f.target, { ...f.options, verifiedHostKey: undefined })
    const resolved = await f.effective(args)
    expect(args).not.toContain('-S')
    expect(resolved.controlMaster).toBe('auto')
    expect(resolved.controlPath).toBe(f.resolvedConfig.controlPath)
  })

  it.skipIf(process.platform === 'win32')('preserves Orca sockets isolated by the accepted fingerprint', async () => {
    const f = await fixture(false)
    const paths: string[] = []
    for (const pin of f.pins) {
      const options = { ...f.options, verifiedHostKey: pin.options }
      const path = getOrcaControlSocketPath(f.target, options)
      expect(path).not.toBeNull()
      const args = buildSshArgs(f.target, options)
      expect(args).not.toContain('-S')
      const resolved = await f.effective(args)
      expect(resolved.controlMaster).toBe('auto')
      expect(resolved.controlPath).toBe(path)
      paths.push(path!)
    }
    expect(paths[0]).not.toBe(paths[1])
  })
})
