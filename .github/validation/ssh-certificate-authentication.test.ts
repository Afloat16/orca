import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { runProcess } from '@orca/process-host'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SshConnection } from './ssh-connection'
import { findSystemSsh } from '../system-transport/system-ssh-binary'
import { initSshHostKeyStoreFile } from '../host-keys/ssh-host-key-store'

// Actual certificate-only authentication: no fake ssh2 client or OpenSSH replies. A local sshd is required.
const sshdPath = process.env.ORCA_CERT_TEST_SSHD_PATH ?? ['/usr/sbin/sshd', '/usr/local/sbin/sshd', '/opt/homebrew/sbin/sshd'].find(existsSync)
const sshPath = findSystemSsh()
const cleanup: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const close of cleanup.reverse()) {
    await close()
  }
  cleanup.length = 0
  vi.unstubAllEnvs()
})

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return
  }
  const closed = once(child, 'close')
  child.kill('SIGTERM')
  await closed
}

async function command(program: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const result = await runProcess({ program, args, env, timeoutMs: 10_000 })
  if (result.code !== 0 || result.timedOut) {
    throw new Error(`${program} failed: ${result.stderr}`)
  }
  return result.stdout
}

async function unusedPort(): Promise<number> {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('No fixture listener address')
  }
  const closed = once(server, 'close')
  server.close()
  await closed
  return address.port
}

type Identity =
  | 'configured certificate'
  | 'companion certificate'
  | 'agent certificate'
  | 'plain key'

async function connectionFixture(identity: Identity): Promise<SshConnection> {
  if (!sshdPath || !sshPath) {
    throw new Error('OpenSSH client and server are required')
  }
  // The runner's nested TMPDIR can exceed the agent socket's Unix path limit.
  const dir = await mkdtemp(join(process.cwd(), 'orca-cert-'))
  cleanup.push(() => rm(dir, { recursive: true, force: true }))
  const port = await unusedPort()
  const username = (await command('/usr/bin/id', ['-un'])).trim()
  initSshHostKeyStoreFile(join(dir, 'host-keys.json'))
  const keygen = join(dirname(sshPath), 'ssh-keygen')
  const key = join(dir, 'identity')
  const ca = join(dir, 'ca')
  const host = join(dir, 'host')
  for (const path of [key, ca, host]) {
    await command(keygen, ['-q', '-t', 'ed25519', '-N', '', '-f', path])
  }
  await command(keygen, [
    '-q',
    '-s',
    ca,
    '-I',
    'orca-test',
    '-n',
    username,
    '-V',
    '-1m:+1h',
    `${key}.pub`
  ])
  const hostPublic = (await readFile(`${host}.pub`, 'utf8')).trim()
  const knownHosts = join(dir, 'known_hosts')
  await writeFile(knownHosts, `[127.0.0.1]:${port} ${hostPublic}\n`)
  const authorized = join(dir, 'authorized_keys')
  await writeFile(authorized, identity === 'plain key' ? await readFile(`${key}.pub`) : '')
  const serverConfig = join(dir, 'sshd_config')
  await writeFile(
    serverConfig,
    [
      `Port ${port}`,
      'ListenAddress 127.0.0.1',
      `HostKey "${host}"`,
      `PidFile "${dir}/sshd.pid"`,
      `AuthorizedKeysFile "${authorized}"`,
      `TrustedUserCAKeys "${ca}.pub"`,
      'PasswordAuthentication no',
      'KbdInteractiveAuthentication no',
      'AuthenticationMethods publickey',
      'UsePAM yes',
      'StrictModes no',
      'LogLevel VERBOSE'
    ].join('\n')
  )
  const server = spawn(sshdPath, ['-D', '-e', '-f', serverConfig], {
    stdio: ['ignore', 'ignore', 'pipe']
  })
  cleanup.push(() => stop(server))
  await new Promise<void>((resolve, reject) => {
    let stderr = ''
    server.stderr?.on('data', (data: Buffer) => {
      stderr += data.toString()
      if (stderr.includes('Server listening on')) {
        resolve()
      }
    })
    server.once('error', reject)
    server.once('exit', () => reject(new Error(`sshd exited: ${stderr}`)))
  })
  let identityAgent = 'none'
  let identityFile = key
  const certificateOptions: string[] = []
  if (identity === 'configured certificate') {
    const certificate = join(dir, 'login certificate.pub')
    await rename(`${key}-cert.pub`, certificate)
    certificateOptions.push(`CertificateFile "${certificate}"`)
  } else if (identity === 'agent certificate') {
    identityAgent = join(dir, 'agent.sock')
    const agent = spawn(join(dirname(sshPath), 'ssh-agent'), ['-D', '-a', identityAgent], {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    cleanup.push(() => stop(agent))
    await new Promise<void>((resolve, reject) => {
      let stderr = ''
      agent.stderr?.on('data', (data: Buffer) => {
        stderr += data.toString()
      })
      agent.stdout?.once('data', () => resolve())
      agent.once('error', reject)
      agent.once('exit', () =>
        reject(new Error(`ssh-agent exited before publishing its socket: ${stderr}`))
      )
    })
    await command(join(dirname(sshPath), 'ssh-add'), [key], {
      ...process.env,
      SSH_AUTH_SOCK: identityAgent
    })
    identityFile = 'none'
    await rm(key)
    await rm(`${key}.pub`)
    await rm(`${key}-cert.pub`)
  } else if (identity === 'plain key') {
    // A certificate alongside this key must stay disabled by the explicit CertificateFile none.
    certificateOptions.push('CertificateFile none')
  }
  const clientConfig = join(dir, 'ssh_config')
  await writeFile(
    clientConfig,
    [
      'Host certificate-fixture',
      'HostName 127.0.0.1',
      `Port ${port}`,
      `User ${username}`,
      `IdentityFile "${identityFile}"`,
      `IdentityAgent "${identityAgent}"`,
      ...certificateOptions,
      `UserKnownHostsFile "${knownHosts}"`,
      'GlobalKnownHostsFile none',
      'StrictHostKeyChecking yes',
      'ControlMaster no',
      'ControlPath none',
      'BatchMode yes'
    ].join('\n')
  )
  // Pin only the external OpenSSH config, without changing HOME or any user SSH files.
  const wrapper = join(dir, 'ssh')
  await writeFile(
    wrapper,
    '#!/bin/sh\nexec "$ORCA_CERT_TEST_SSH" -F "$ORCA_CERT_TEST_CONFIG" "$@"\n',
    { mode: 0o700 }
  )
  await symlink(join(dirname(sshPath), 'ssh-add'), join(dir, 'ssh-add'))
  vi.stubEnv('ORCA_SYSTEM_SSH_PATH', wrapper)
  vi.stubEnv('ORCA_CERT_TEST_SSH', sshPath)
  vi.stubEnv('ORCA_CERT_TEST_CONFIG', clientConfig)
  const connection = new SshConnection(
    {
      id: 'certificate-fixture',
      label: 'certificate-fixture',
      configHost: 'certificate-fixture',
      host: '127.0.0.1',
      port,
      username,
      source: 'ssh-config',
      systemSshConnectionReuse: false
    },
    { onStateChange: () => {}, onCredentialRequest: async () => null }
  )
  cleanup.push(() => connection.disconnect())
  return connection
}

describe.skipIf(process.platform === 'win32' || !sshdPath || !sshPath)(
  'OpenSSH certificate authentication',
  () => {
    it('connects and executes with a configured certificate', async () => {
      await authenticateAndExecute('configured certificate')
    }, 20_000)
    it('connects and executes with an automatic companion certificate', async () => {
      await authenticateAndExecute('companion certificate')
    }, 20_000)
    it('connects and executes using only the certificate and key retained by an isolated agent', async () => {
      await authenticateAndExecute('agent certificate')
    }, 20_000)
    it('keeps plain-key authentication on ssh2 when CertificateFile none disables the companion', async () => {
      const connection = await authenticateAndExecute('plain key')
      expect(connection.getClient()).not.toBeNull()
    }, 20_000)
  }
)

async function authenticateAndExecute(identity: Identity): Promise<SshConnection> {
  const connection = await connectionFixture(identity)
  await connection.connect()
  const channel = await connection.execWithClosedStdin('printf certificate-authenticated')
  const output: Buffer[] = []
  channel.on('data', (data: Buffer) => output.push(data))
  const [code] = await once(channel, 'close')
  expect(code).toBe(0)
  expect(Buffer.concat(output).toString()).toBe('certificate-authenticated')
  return connection
}
