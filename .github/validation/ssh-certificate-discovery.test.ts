import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { runProcess } from '@orca/process-host'
import { findSystemSsh } from './system-ssh-binary'
import { requiresSystemSshForCertificate } from './ssh-certificate-transport'
import { parseSshGOutput } from '../config/ssh-g-config-resolution'

let dir: string | undefined
afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }) })

it('discovers actual OpenSSH certificates and preserves CertificateFile none on this platform', async () => {
  const ssh = findSystemSsh()
  if (!ssh) throw new Error('OpenSSH is required for this validation')
  dir = await mkdtemp(join(tmpdir(), 'ocert-'))
  const key = join(dir, 'identity')
  const ca = join(dir, 'ca')
  const keygen = join(dirname(ssh), process.platform === 'win32' ? 'ssh-keygen.exe' : 'ssh-keygen')
  const run = async (program: string, args: string[]) => {
    const result = await runProcess({ program, args, timeoutMs: 10_000 })
    expect(result.code, result.stderr).toBe(0)
    return result.stdout
  }
  for (const path of [key, ca]) await run(keygen, ['-q', '-t', 'ed25519', '-N', '', '-f', path])
  await run(keygen, ['-q', '-s', ca, '-I', 'orca-discovery', '-n', 'test', '-V', '-1m:+1h', `${key}.pub`])
  const target = { id: 'fixture', label: 'fixture', host: 'fixture.invalid', configHost: 'fixture.invalid', port: 22, username: 'test', source: 'manual' as const, identityFile: key, identityAgent: 'none' }
  await expect(requiresSystemSshForCertificate(target, null)).resolves.toBe(true)
  const certificate = join(dir, 'certificate with spaces.pub')
  await writeFile(certificate, await readFile(`${key}-cert.pub`))
  const configPath = join(dir, 'config')
  const quotePath = (path: string) => `"${process.platform === 'win32' ? path.replaceAll('\\', '/') : path}"`
  const config = ['Host fixture.invalid', `IdentityFile ${quotePath(key)}`, 'IdentityAgent none']
  await writeFile(configPath, [...config, `CertificateFile ${quotePath(certificate)}`].join('\n'))
  const explicit = parseSshGOutput(await run(ssh, ['-F', configPath, '-G', 'fixture.invalid']))
  expect(explicit.certificateFile?.length).toBe(1)
  await expect(requiresSystemSshForCertificate(target, explicit)).resolves.toBe(true)
  await writeFile(configPath, [...config, 'CertificateFile none'].join('\n'))
  const disabled = parseSshGOutput(await run(ssh, ['-F', configPath, '-G', 'fixture.invalid']))
  expect(disabled.certificateFile).toEqual(['none'])
  await expect(requiresSystemSshForCertificate(target, disabled)).resolves.toBe(false)
  await writeFile(`${key}-cert.pub`, await readFile(`${key}.pub`))
  await expect(requiresSystemSshForCertificate(target, null)).resolves.toBe(false)
}, 20_000)
