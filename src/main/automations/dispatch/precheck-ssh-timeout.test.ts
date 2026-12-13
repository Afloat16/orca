import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { createConnection, type Socket } from 'node:net'
import ssh2, { type ClientChannel, type Server } from 'ssh2'
import { afterEach, expect, it, vi } from 'vitest'
import { getSshConnectionManager } from '../../ssh/targets/ssh-target-registry'
import { runAutomationPrecheck } from './precheck-runner'

vi.mock('../../ssh/targets/ssh-target-registry', () => ({ getSshConnectionManager: vi.fn() }))

let server: Server | undefined
let client: ssh2.Client | undefined
let socket: Socket | undefined

afterEach(async () => {
  vi.useRealTimers()
  socket?.resume()
  if (client) {
    const closed = once(client, 'close')
    client.end()
    await closed
  }
  server?.close()
})

it('settles an SSH precheck timeout while its close acknowledgement cannot arrive', async () => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  })
  server = new ssh2.Server({ hostKeys: [privateKey] }, (connection) => {
    connection.on('authentication', (context) => context.accept())
    connection.on('session', (acceptSession) => {
      acceptSession().on('exec', (acceptExec, _reject, info) => {
        const remote = acceptExec()
        remote.write('precheck started\n')
        if (info.command.endsWith('echo ready')) {
          remote.exit(0)
          remote.end()
        }
      })
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('The SSH test server has no port')
  }
  socket = createConnection({ host: '127.0.0.1', port: address.port })
  client = new ssh2.Client()
  client.connect({ sock: socket, username: 'precheck', password: 'test' })
  await once(client, 'ready')

  const session = client
  const opened = Promise.withResolvers<ClientChannel>()
  // Only the registered connection is substituted; exec and channel traffic use real SSH.
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the precheck only reads these manager and connection methods.
  vi.mocked(getSshConnectionManager).mockReturnValue({
    getConnection: () => ({
      getState: () => ({ status: 'connected' }),
      execWithClosedStdin: (command: string) =>
        new Promise<ClientChannel>((resolve, reject) => {
          session.exec(command, (error, channel) => {
            if (error) {
              reject(error)
              return
            }
            opened.resolve(channel)
            resolve(channel)
          })
        })
    })
  } as unknown as ReturnType<typeof getSshConnectionManager>)

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const result = runAutomationPrecheck({
    precheck: { command: 'wait for work', timeoutSeconds: 5 },
    target: { type: 'ssh', cwd: '/repo', connectionId: 'host' }
  })
  const channel = await opened.promise
  await once(channel, 'data')
  // A receive-side interruption must not make the configured timeout await a peer's reply.
  socket.pause()
  await vi.advanceTimersByTimeAsync(5000)
  const atDeadline = await Promise.race([result, Promise.resolve(null)])
  expect(atDeadline).toMatchObject({
    exitCode: null,
    timedOut: true,
    stdout: 'precheck started\n',
    error: 'Precheck timed out after 5s.'
  })

  const closed = once(channel, 'close')
  socket.resume()
  await closed
  const next = await runAutomationPrecheck({
    precheck: { command: 'echo ready', timeoutSeconds: 5 },
    target: { type: 'ssh', cwd: '/repo', connectionId: 'host' }
  })
  expect(next).toMatchObject({ exitCode: 0, timedOut: false, error: null })
})
