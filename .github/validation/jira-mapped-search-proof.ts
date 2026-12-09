import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { syncBuiltinESMExports } from 'node:module'

async function main() {
  const profile = await mkdtemp(join(os.tmpdir(), 'orca-jira-mapped-search-'))
  const originalHomedir = os.homedir
  os.homedir = () => profile
  syncBuiltinESMExports()
  const { setSecretStore } = await import('./src/shared/secure-storage/secret-store')
  setSecretStore({
    isEncryptionAvailable: () => false,
    encryptString: () => { throw new Error('Unexpected encryption') },
    decryptString: () => { throw new Error('Unexpected decryption') },
    describeProtectionGap: () => null
  })
  const store = await import('./src/main/jira/site-credential-store')
  const client = await import('./src/main/jira/client')
  const { listIssues, searchIssues } = await import('./src/main/jira/jira-issue-search')
  const { buildJiraIssuePrompt } = await import('./src/renderer/src/components/task-page/jira/creation/jira-prompt-templates')
  const sprintField = 'customfield_10001'
  const pointsField = 'customfield_10002'
  const baseFields = ['summary', 'project', 'issuetype', 'status', 'assignee', 'reporter', 'priority', 'labels', 'created', 'updated', 'parent', 'timeoriginalestimate', 'timeestimate', sprintField, pointsField]
  const states = [
    { id: 'cloud-mapped', key: 'CLOUD-1', authType: 'cloud' as const, customField: 'customfield_22102', mapping: 'customfield_22102' as string | undefined, body: 'Mapped Cloud issue body', updated: '2026-12-09T03:00:00.000Z' },
    { id: 'server-mapped', key: 'SERVER-2', authType: 'server' as const, customField: 'customfield_33103', mapping: 'customfield_33103' as string | undefined, body: 'Mapped Data Center issue body', updated: '2026-12-09T02:00:00.000Z' },
    { id: 'cloud-default', key: 'DEFAULT-3', authType: 'cloud' as const, customField: 'customfield_44104', mapping: undefined as string | undefined, body: 'Unrequested custom body', updated: '2026-12-09T01:00:00.000Z' }
  ]
  type State = typeof states[number]
  type Receipt = { siteId: string; path: string; method: string; fields?: string[]; returnedFields?: string[]; jql?: string }
  const authorization = new Map<string, State>()
  const requests: Receipt[] = []
  const adf = (text: string) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  const server = createServer(async (req, res) => {
    try {
      const state = authorization.get(req.headers.authorization ?? '')
      assert(state, 'Request must use a real stored fixture connection')
      const path = new URL(req.url!, 'http://localhost').pathname
      const receipt: Receipt = { siteId: state.id, path, method: req.method! }
      requests.push(receipt)
      res.setHeader('content-type', 'application/json')
      const api = state.authType === 'server' ? '/rest/api/2' : '/rest/api/3'
      if (path === `${api}/field`) {
        assert.equal(req.method, 'GET')
        res.end(JSON.stringify([
          { id: state.customField, name: 'Issue body', schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' } },
          { id: sprintField, name: 'Sprint', schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } },
          { id: pointsField, name: 'Story Points', schema: { custom: 'com.pyxis.greenhopper.jira:jsw-story-points' } }
        ]))
        return
      }
      assert.equal(path, state.authType === 'server' ? `${api}/search` : `${api}/search/jql`)
      assert.equal(req.method, 'POST')
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(Buffer.from(chunk))
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      assert(Array.isArray(payload.fields) && payload.fields.every((field: unknown) => typeof field === 'string'))
      assert.equal(typeof payload.jql, 'string')
      assert(payload.jql.length > 0)
      assert(Number.isInteger(payload.maxResults) && payload.maxResults > 0)
      receipt.fields = payload.fields
      receipt.jql = payload.jql
      const allFields = {
        summary: `Review issue on ${state.id}`,
        description: 'Unrequested standard description',
        [state.customField]: state.authType === 'cloud' ? adf(state.body) : state.body,
        project: { id: '10001', key: 'REVIEW', name: 'Review project' },
        issuetype: { id: '1', name: 'Bug' },
        status: { id: '1', name: 'Open', statusCategory: { key: 'new', name: 'To Do' } },
        assignee: { accountId: 'fixture-user', name: 'fixture-user', displayName: 'Fixture user' },
        reporter: { accountId: 'fixture-user', name: 'fixture-user', displayName: 'Fixture user' },
        priority: { id: '3', name: 'Medium' }, labels: ['fixture'],
        created: '2026-12-01T00:00:00.000Z', updated: state.updated,
        parent: null, timeoriginalestimate: 3600, timeestimate: 1800,
        [sprintField]: [{ id: 1, name: 'Sprint A', state: 'active' }],
        [pointsField]: 5
      }
      const fields = Object.fromEntries(Object.entries(allFields).filter(([key]) => payload.fields.includes(key)))
      receipt.returnedFields = Object.keys(fields)
      res.end(JSON.stringify({ issues: [{ id: state.id, key: state.key, fields }], isLast: true }))
    } catch (error) {
      res.statusCode = 400
      res.end(JSON.stringify({ errorMessages: [error instanceof Error ? error.message : String(error)] }))
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`
  const reports: { name: string; passed: boolean; error?: string; code?: string; actual?: unknown; expected?: unknown }[] = []
  const captures = new Map<string, { rows: Awaited<ReturnType<typeof listIssues>>; requests: Receipt[]; expectedSiteIds: string[] }>()
  async function record(name: string, expectedSites: State[], read: () => Promise<Awaited<ReturnType<typeof listIssues>>>) {
    const start = requests.length
    try {
      const rows = await read()
      const traffic = requests.slice(start)
      captures.set(name, { rows: structuredClone(rows), requests: structuredClone(traffic), expectedSiteIds: expectedSites.map(state => state.id) })
      assert.deepEqual(rows.map(row => row.siteId).sort(), expectedSites.map(state => state.id).sort())
      const searches = traffic.filter(request => request.method === 'POST')
      assert.equal(searches.length, expectedSites.length, 'Exactly one search per site, with no detail lookup')
      assert(traffic.every(request => request.path.endsWith('/field') || request.path.endsWith('/search') || request.path.endsWith('/search/jql')))
      for (const state of expectedSites) {
        const row = rows.find(row => row.siteId === state.id)!
        const request = searches.find(request => request.siteId === state.id)!
        assert.equal(row.key, state.key)
        assert.equal(row.sprint, 'Sprint A')
        assert.equal(row.storyPoints, 5)
        assert.equal(row.description, state.mapping ? state.body : '')
        assert.deepEqual(request.fields, [...baseFields, ...(state.mapping ? [state.mapping] : [])])
        assert.equal(new Set(request.fields).size, request.fields!.length)
        assert.equal(request.fields!.includes('description'), false)
        assert.equal(request.fields!.includes('attachment'), false)
        const prompt = buildJiraIssuePrompt(row)
        assert(prompt.includes(row.key) && prompt.includes(row.title) && prompt.includes(row.url))
        assert.equal(prompt.includes(state.body), Boolean(state.mapping))
        assert.equal(prompt.includes('Unrequested standard description'), false)
      }
      reports.push({ name, passed: true })
    } catch (error) {
      const detail = error as { code?: string; actual?: unknown; expected?: unknown }
      reports.push({ name, passed: false, error: error instanceof Error ? error.message : String(error), code: detail.code, actual: detail.actual, expected: detail.expected })
    }
  }
  try {
    for (const state of states) await store.saveToken(state.id, `isolated-${state.id}-token`)
    await store.writeSiteFile({ version: 1, activeSiteId: states[0].id, selectedSiteId: states[0].id, sites: states.map(state => ({
      id: state.id, siteUrl: origin, email: state.authType === 'cloud' ? `${state.id}@example.invalid` : '',
      displayName: state.id, accountId: state.id, authType: state.authType,
      ...(state.mapping ? { descriptionField: state.mapping } : {})
    })) })
    for (const entry of await client.getClients('all')) authorization.set(entry.authorization, states.find(state => state.id === entry.site.id)!)
    assert.equal(authorization.size, 3)
    await record('Cloud mapped list includes body and copy prompt', [states[0]], () => listIssues('assigned', 2, states[0].id, true))
    await record('Data Center mapped list includes body and copy prompt', [states[1]], () => listIssues('assigned', 2, states[1].id, true))
    await record('Mixed-site search retains each mapping and the default metadata-only result', states, () => searchIssues('project = REVIEW', 5, 'all', undefined, true))
    await record('Unconfigured Cloud list keeps the exact metadata-only fields', [states[2]], () => listIssues('assigned', 2, states[2].id, true))
    const reset = await client.configureSiteDescriptionField(states[1].id, 'description')
    assert.equal(reset.id, states[1].id)
    assert.equal(reset.descriptionField, undefined)
    states[1].mapping = undefined
    await record('Reset Data Center search restores the exact metadata-only fields', [states[1]], () => searchIssues('project = REVIEW', 2, states[1].id, undefined, true))
    const expectedFailures = process.env.JIRA_SEARCH_MODE === 'before' ? [
      'Cloud mapped list includes body and copy prompt',
      'Data Center mapped list includes body and copy prompt',
      'Mixed-site search retains each mapping and the default metadata-only result'
    ] : []
    assert.deepEqual(reports.filter(report => !report.passed).map(report => report.name), expectedFailures)
    assert.equal(reports.length, 5)
    for (const name of expectedFailures) {
      const report = reports.find(report => report.name === name)!
      assert.equal(report.code, 'ERR_ASSERTION')
      assert.equal(report.actual, '')
      assert(states.some(state => state.body === report.expected))
      const capture = captures.get(name)!
      assert(capture, 'The baseline must reach the actual search response')
      assert.deepEqual(capture.rows.map(row => row.siteId).sort(), [...capture.expectedSiteIds].sort())
      const searches = capture.requests.filter(request => request.method === 'POST')
      assert.equal(searches.length, capture.expectedSiteIds.length)
      for (const row of capture.rows) {
        const request = searches.find(request => request.siteId === row.siteId)!
        assert.deepEqual(request.fields, baseFields)
        assert.equal(row.description, '')
        assert.equal(buildJiraIssuePrompt(row).includes(states.find(state => state.id === row.siteId)!.body), false)
        assert.equal(request.returnedFields!.some(field => states.some(state => state.customField === field)), false)
      }
    }
    assert(requests.every(request => !/\/issue\//.test(request.path)), 'No request may hydrate individual issue details')
    console.log(JSON.stringify({ profileIsolated: true, reports, receipts: [...captures.entries()].map(([name, capture]) => ({ name, ...capture })) }, null, 2))
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
    os.homedir = originalHomedir
    syncBuiltinESMExports()
    await rm(profile, { recursive: true, force: true })
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
