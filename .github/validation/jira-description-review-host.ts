import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { syncBuiltinESMExports } from 'node:module'

async function main() {
  const profile = await mkdtemp(join(os.tmpdir(), 'orca-jira-description-review-'))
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
  const { listCreateFields } = await import('./src/main/jira/jira-issue-create-metadata')
  const { createIssue } = await import('./src/main/jira/jira-issue-mutations')
  const { buildJiraCreateSubmission } = await import('./src/renderer/src/components/task-page/jira/creation/task-page-jira-create-fields')
  const { markdownToAdf } = await import('./src/main/jira/markdown-adf')
  const mapped = 'customfield_22102'
  const optional = 'customfield_22103'
  const body = 'Mapped issue body'
  const standardBody = 'Required standard description'
  const adf = (text: string) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  const custom = (key: string, required: boolean) => ({
    fieldId: key, name: key === mapped ? 'Issue details' : 'Optional details', required,
    schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' }
  })
  const standard = (required: boolean) => ({ fieldId: 'description', name: 'Standard description', required, schema: { type: 'string', system: 'description' } })
  let scenario = { authType: 'cloud', mapping: mapped, standard: true, fields: [standard(true), custom(mapped, false)] }
  const requests: { path: string; method: string; fields?: Record<string, unknown> }[] = []
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url!, 'http://localhost').pathname
      requests.push({ path, method: req.method! })
      res.setHeader('content-type', 'application/json')
      if (path.endsWith('/field')) {
        res.end(JSON.stringify([custom(mapped, false), custom(optional, false)].map(field => ({ ...field, id: field.fieldId }))))
        return
      }
      if (path.includes('/createmeta/')) {
        assert.equal(req.method, 'GET')
        res.end(JSON.stringify({ values: scenario.fields, startAt: 0, maxResults: 100, total: scenario.fields.length, isLast: true }))
        return
      }
      assert.equal(path, scenario.authType === 'cloud' ? '/rest/api/3/issue' : '/rest/api/2/issue')
      assert.equal(req.method, 'POST')
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(Buffer.from(chunk))
      const { fields } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      requests.at(-1)!.fields = fields
      const expectedBody = scenario.authType === 'cloud' ? adf(body) : body
      assert.deepEqual(fields[scenario.mapping], expectedBody)
      if (scenario.standard && scenario.mapping !== 'description') {
        assert.deepEqual(fields.description, scenario.authType === 'cloud' ? adf(standardBody) : standardBody)
      } else if (!scenario.standard) {
        assert.equal(Object.hasOwn(fields, 'description'), false)
      }
      res.end(JSON.stringify({ id: '10002', key: 'REVIEW-1', self: '/issue/10002' }))
    } catch (error) {
      res.statusCode = 400
      res.end(JSON.stringify({ errorMessages: [error instanceof Error ? error.message : String(error)] }))
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`
  const siteId = 'review-site'
  const metadata: Record<string, unknown> = {}
  const reports: { name: string; passed: boolean; error?: string }[] = []
  const postReceipts = new Map<string, typeof requests>()
  async function record(name: string, run: () => Promise<void>) {
    const firstRequest = requests.length
    try { await run(); reports.push({ name, passed: true }) }
    catch (error) { reports.push({ name, passed: false, error: error instanceof Error ? error.message : String(error) }) }
    postReceipts.set(name, requests.slice(firstRequest).filter(request => request.method === 'POST'))
  }
  async function prepare(authType: 'cloud' | 'server', mapping: string, hasStandard: boolean, customRequired: boolean, key: string) {
    scenario = {
      authType, mapping, standard: hasStandard,
      fields: [...(hasStandard ? [standard(true)] : []), custom(mapped, customRequired), custom(optional, false)]
    }
    await store.writeSiteFile({ version: 1, activeSiteId: siteId, selectedSiteId: siteId, sites: [{
      id: siteId, siteUrl: origin, email: authType === 'cloud' ? 'review@example.invalid' : '',
      displayName: 'Review fixture', accountId: 'review', authType
    }] })
    await client.configureSiteDescriptionField(siteId, mapping)
    const fields = await listCreateFields('10001', '1', siteId, true)
    assert.equal(fields.find(field => field.isDescription)?.key, mapping === 'description' ? undefined : mapping)
    metadata[key] = fields
    return fields
  }
  async function submit(fields: Awaited<ReturnType<typeof listCreateFields>>, includeStandard: boolean) {
    const values = includeStandard ? { description: standardBody } : {}
    const submission = buildJiraCreateSubmission(fields, values)
    const before = requests.length
    const result = await createIssue({ siteId, projectId: '10001', issueTypeId: '1', title: 'Review issue', description: body, ...submission })
    assert.equal(requests.length, before + 1, 'Creation must remain one mutation without an extra metadata lookup')
    assert.equal(result.ok, true, JSON.stringify(result))
  }
  try {
    await store.saveToken(siteId, 'isolated-fixture-token')
    await record('cloud required standard description alongside optional mapped body', async () => {
      const fields = await prepare('cloud', mapped, true, false, 'dualOptional')
      assert.equal(fields.find(field => field.key === 'description')?.schema?.type, 'string')
      await submit(fields, true)
    })
    await record('cloud required standard description alongside required mapped body', async () => {
      const fields = await prepare('cloud', mapped, true, true, 'dualRequired')
      await submit(fields, true)
    })
    await record('Data Center required standard description uses text', async () => {
      const fields = await prepare('server', mapped, true, false, 'serverDual')
      await submit(fields, true)
    })
    await record('create screen without standard description remains mapped only', async () => {
      const fields = await prepare('cloud', mapped, false, true, 'noStandard')
      await submit(fields, false)
    })
    await record('default Cloud description remains ADF', async () => {
      const fields = await prepare('cloud', 'description', true, false, 'default')
      await submit(fields, false)
    })
    await record('default Data Center description remains text', async () => {
      const fields = await prepare('server', 'description', true, false, 'defaultServer')
      await submit(fields, false)
    })
    await record('already encoded standard description remains unchanged', async () => {
      await prepare('cloud', mapped, true, false, 'dualOptional')
      const before = requests.length
      const result = await createIssue({ siteId, projectId: '10001', issueTypeId: '1', title: 'Review issue', description: body, customFields: { description: adf(standardBody) } })
      assert.equal(result.ok, true, JSON.stringify(result))
      assert.equal(requests.length, before + 1)
      assert.deepEqual(requests.at(-1)!.fields!.description, adf(standardBody))
    })
    await record('conflicting mapped body is refused before network mutation', async () => {
      const before = requests.length
      const result = await createIssue({ siteId, projectId: '10001', issueTypeId: '1', title: 'Review issue', description: body, customFields: { [mapped]: 'Conflicting body' } })
      assert.equal(result.ok, false)
      assert.equal(requests.length, before)
      assert('error' in result && result.error.includes('not both'))
    })
    for (const [mapping, key] of [['description', 'mappingDefault'], [mapped, 'mappingRequired'], [optional, 'mappingOptional']]) {
      scenario = { authType: 'cloud', mapping, standard: true, fields: [standard(false), custom(mapped, true), custom(optional, false)] }
      await store.writeSiteFile({ version: 1, activeSiteId: siteId, selectedSiteId: siteId, sites: [{ id: siteId, siteUrl: origin, email: 'review@example.invalid', displayName: 'Review fixture', accountId: 'review', authType: 'cloud', descriptionField: mapping === 'description' ? undefined : mapping }] })
      metadata[key] = await listCreateFields('10001', '1', siteId, true)
    }
    assert.deepEqual(await markdownToAdf(body), adf(body))
    await writeFile(process.env.JIRA_METADATA_OUT!, JSON.stringify(metadata, null, 2))
    console.log(JSON.stringify({ profileIsolated: true, reports }, null, 2))
    const expectedFailures = process.env.JIRA_REVIEW_MODE === 'before'
      ? ['cloud required standard description alongside optional mapped body', 'cloud required standard description alongside required mapped body']
      : []
    assert.deepEqual(reports.filter(report => !report.passed).map(report => report.name), expectedFailures)
    assert.equal(reports.length, 8)
    for (const name of expectedFailures) {
      const posts = postReceipts.get(name)!
      assert.equal(posts.length, 1, 'Counterexample must reach one actual Jira mutation')
      assert.equal(posts[0].path, '/rest/api/3/issue')
      assert.equal(posts[0].fields!.description, standardBody)
      assert.deepEqual(posts[0].fields![mapped], adf(body))
    }
    console.log(JSON.stringify({ counterexampleMutationReceipts: expectedFailures.map(name => ({ name, requests: postReceipts.get(name) })) }, null, 2))
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
    os.homedir = originalHomedir
    syncBuiltinESMExports()
    await rm(profile, { recursive: true, force: true })
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
