import { afterEach, expect, it } from 'vitest'
import { setMainHttpClient } from '../../network/http-client'
import { LinearClient } from './linear-graphql-client'

afterEach(() => setMainHttpClient(null))

function servePages(cursors: (string | null)[], hasNextPage = true): void {
  let index = 0
  setMainHttpClient({
    fetch: async () => {
      const cursor = cursors[index++]
      return Response.json({
        data: {
          teams: {
            nodes: [{ id: `team-${index}`, name: `Team ${index}`, key: `T${index}` }],
            pageInfo: { hasNextPage, endCursor: cursor }
          }
        }
      })
    },
    proxySession: () => null
  })
}

const client = () => new LinearClient({ apiKey: 'fixture-key' })
const incomplete = 'Linear pagination did not provide a new cursor; this connection is incomplete.'

it('refuses a connection that promises another page without a cursor', async () => {
  servePages([null])
  await expect(client().teams()).rejects.toThrow(incomplete)
  servePages([null], false)
  expect((await client().teams()).nodes.map((team) => team.id)).toEqual(['team-1'])
})

it('rejects a cursor cycle before appending the repeated page', async () => {
  servePages(['cursor-a', 'cursor-b', 'cursor-a'])
  const page = await client().teams()
  await page.fetchNext()
  await expect(page.fetchNext()).rejects.toThrow(incomplete)
  expect(page.nodes.map((team) => team.id)).toEqual(['team-1', 'team-2'])
  expect(page.pageInfo.endCursor).toBe('cursor-b')
})
