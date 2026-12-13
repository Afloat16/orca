import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { agyCredentialPresenceWithSlot } from './agy-credential-presence'
import { agyKeychainUnifiedLogin, syncAgyUnifiedSessionFlag } from './agy-unified-session'

const execute = promisify(execFile)
const security = async (...args: string[]) =>
  (await execute('/usr/bin/security', args, { timeout: 10_000, maxBuffer: 64 * 1024 })).stdout

it.skipIf(process.platform !== 'darwin')(
  'recognizes the Gemini-home marker with an actual disposable macOS keychain',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'orca-agy-marker-native-'))
    const home = join(root, 'home')
    const app = join(home, '.gemini', 'antigravity-cli')
    const slot = join(root, 'slot')
    const keychain = join(root, 'fixture.keychain-db')
    const password = randomUUID()
    const original = [
      ...(await security('list-keychains', '-d', 'user')).matchAll(/"([^"]+)"/g)
    ].map((match) => match[1])
    let created = false
    try {
      await mkdir(app, { recursive: true })
      await mkdir(slot)
      await writeFile(join(home, '.gemini', 'antigravity-unified-session'), '')
      await security('create-keychain', '-p', password, keychain)
      created = true
      await security('unlock-keychain', '-p', password, keychain)
      await security(
        'add-generic-password',
        '-s',
        'gemini',
        '-a',
        'antigravity-unified',
        '-w',
        'disposable-fixture-value-not-an-oauth-token',
        keychain
      )
      await security('list-keychains', '-d', 'user', '-s', keychain)

      expect(
        await Promise.all([
          agyKeychainUnifiedLogin(home, {}),
          agyCredentialPresenceWithSlot(home, { env: {} })
        ])
      ).toEqual(['active', { presence: 'present', unified: true }])
      await syncAgyUnifiedSessionFlag(slot, home, true, {})
      expect(await readFile(join(slot, 'antigravity-oauth-token-unified-session'), 'utf8')).toBe('')

      await writeFile(join(app, 'antigravity-oauth-token'), '{"access_token":"selected-fixture"}')
      expect(await agyKeychainUnifiedLogin(home, {})).toBe('inactive')
      expect(await agyCredentialPresenceWithSlot(home, { env: {} })).toEqual({
        presence: 'present',
        unified: false
      })
      await rm(join(app, 'antigravity-oauth-token'))
      await security(
        'delete-generic-password',
        '-s',
        'gemini',
        '-a',
        'antigravity-unified',
        keychain
      )
      expect(await agyKeychainUnifiedLogin(home, {})).toBe('inactive')
      expect(await agyCredentialPresenceWithSlot(home, { env: {} })).toEqual({
        presence: 'absent',
        unified: false
      })
    } finally {
      await security('list-keychains', '-d', 'user', '-s', ...original)
      if (created) {
        await security('delete-keychain', keychain)
      }
      await rm(root, { recursive: true, force: true })
    }
  },
  30_000
)
