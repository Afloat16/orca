import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { defineFixture } from '@/component-fixtures/component-fixture'
import { PortalContainerContext } from '@/components/ui/portal-container-context'
import { TaskPageJiraIssueDialog } from './IssueDialog'
import { useTaskPageJiraCreationProjects } from './use-task-page-jira-creation-projects'
import { useTaskPageJiraCreationMetadata } from './use-task-page-jira-creation-metadata'
import { useTaskPageJiraIssueCreation } from './use-task-page-jira-issue-creation'
import metadata from './JiraDescriptionReview.metadata.json'

const fixed = import.meta.env.VITE_JIRA_REVIEW_MODE === 'after'
const mapped = 'customfield_22102'
const optional = 'customfield_22103'
const bodyText = 'Mapped issue body'
const standardText = 'Required standard description'
const titleText = 'Application fails to start'
const project = { id: '10001', key: 'REVIEW', name: 'Review project', siteId: 'review-site' }
const projects = [project]
const issueType = { id: '1', name: 'Bug' }
const types = [issueType]
const source = { kind: 'local' }
const settings = { activeRuntimeEnvironmentId: null }
const noop = () => {}
let active: any
let currentScenario = ''
let remoteMapping = 'description'
let holdMetadata = false
let requests: { mapping: string; resolve: () => void }[] = []
let submitted: any[] = []
let issueTypeRequests = 0

function fieldsFor(mapping: string) {
  if (currentScenario === 'legacyNoMarkers' || currentScenario === 'legacyMarked') {
    const fields = structuredClone(metadata[currentScenario === 'legacyNoMarkers' ? 'dualRequired' : 'staleChanged'])
    return fields.map(({ isDescription, ...field }) => currentScenario === 'legacyMarked' && isDescription ? { ...field, isDescription } : field)
  }
  const key = currentScenario === 'mappingChanges'
    ? mapping === 'description' ? 'mappingDefault' : mapping === mapped ? 'mappingRequired' : 'mappingOptional'
    : currentScenario
  return structuredClone(metadata[key])
}

function setup(scenario: string, mapping: string) {
  currentScenario = scenario
  remoteMapping = mapping
  holdMetadata = false
  requests = []
  submitted = []
  issueTypeRequests = 0
  active = null
  window.api.jira.listIssueTypes = async () => { issueTypeRequests += 1; return types }
  window.api.jira.listCreateFields = async (args) => {
    if (args.siteId !== project.siteId || args.projectIdOrKey !== project.id || args.issueTypeId !== issueType.id) throw new Error('Wrong metadata scope')
    const requestedMapping = remoteMapping
    const fields = fieldsFor(requestedMapping)
    return new Promise(resolve => {
      const complete = () => resolve(fields)
      requests.push({ mapping: requestedMapping, resolve: complete })
      if (!holdMetadata) complete()
    })
  }
  window.api.jira.createIssue = async args => {
    submitted.push(structuredClone(args))
    return { ok: true, id: '10002', key: 'REVIEW-1' }
  }
  window.api.jira.getIssue = async () => null
}

function Review({ initialMapping }: { initialMapping: string }) {
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [mapping, setMapping] = useState(initialMapping)
  const [otherMapping, setOtherMapping] = useState('customfield_99999')
  const [body, setBody] = useState(bodyText)
  const [title, setTitle] = useState(titleText)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [typeId, setTypeId] = useState<string | null>(null)
  const [projectOpen, setProjectOpen] = useState(false)
  const [projectQuery, setProjectQuery] = useState('')
  const [commandValue, setCommandValue] = useState('')
  const [customValues, setCustomValues] = useState({})
  const [open, setOpen] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [availableTypes, setAvailableTypes] = useState([])
  const [typesLoading, setTypesLoading] = useState(false)
  const [fields, setFields] = useState([])
  const [fieldsLoading, setFieldsLoading] = useState(false)
  const [fieldsError, setFieldsError] = useState(null)
  const inputRef = useRef(null)
  const providerRef = useRef('jira-description-review')
  const model = useTaskPageJiraCreationProjects({
    settings, jiraTaskSourceContext: source, jiraConnected: true,
    jiraSites: [
      { id: 'other-site', descriptionField: otherMapping },
      { id: project.siteId, descriptionField: mapping }
    ],
    providerRuntimeContextKey: providerRef.current,
    providerRuntimeContextKeyRef: providerRef,
    availableJiraIssueTypes: availableTypes,
    setAvailableJiraIssueTypes: setAvailableTypes,
    availableJiraProjects: projects,
    jiraCreateFields: fields, setJiraCreateFields: setFields,
    jiraCreateFieldsLoading: fieldsLoading, setJiraCreateFieldsLoading: setFieldsLoading,
    jiraCreateFieldsError: fieldsError, setJiraCreateFieldsError: setFieldsError,
    jiraIssueTypesLoading: typesLoading, setJiraIssueTypesLoading: setTypesLoading,
    newJiraIssueBody: body, setNewJiraIssueBody: setBody,
    newJiraIssueTitle: title, setNewJiraIssueTitle: setTitle,
    handleNewJiraIssueTitleChange: setTitle,
    newJiraIssueCustomFieldValues: customValues, setNewJiraIssueCustomFieldValues: setCustomValues,
    newJiraIssueProjectComboboxOpen: projectOpen, setNewJiraIssueProjectComboboxOpen: setProjectOpen,
    newJiraIssueProjectId: projectId, setNewJiraIssueProjectId: setProjectId,
    newJiraIssueProjectQuery: projectQuery, setNewJiraIssueProjectQuery: setProjectQuery,
    newJiraIssueProjectCommandValue: commandValue, setNewJiraIssueProjectCommandValue: setCommandValue,
    newJiraIssueProjectSearchInputRef: inputRef,
    newJiraIssueTypeId: typeId, setNewJiraIssueTypeId: setTypeId,
    selectedJiraSiteId: 'all',
    newJiraIssueOpen: open, setNewJiraIssueOpen: setOpen,
    newJiraIssueSubmitting: submitting, setNewJiraIssueSubmitting: setSubmitting,
    newJiraIssueAssignee: null, setNewJiraIssueAssignee: noop,
    newJiraIssueSummaryAvailable: false, newJiraIssueSummaryGenerating: false,
    newJiraIssueSummaryError: null, submitShortcutLabel: 'Ctrl+Enter',
    setSelectedJiraIssue: noop, setJiraIssues: noop, setJiraRefreshNonce: noop,
    discardNewJiraIssueDraft: noop
  } as any)
  useTaskPageJiraCreationMetadata(model)
  useTaskPageJiraIssueCreation(model as any)
  active = {
    model,
    changeMapping(next: string) { remoteMapping = next; setMapping(next) },
    changeOtherSite() { setOtherMapping('customfield_88888') },
    reopen() { setOpen(true); setTitle(titleText); setBody(bodyText); setCustomValues({}) }
  }
  return <div ref={setBox} className="relative h-[820px] w-[760px] translate-x-0 bg-background">
    {box ? <PortalContainerContext.Provider value={box}><TaskPageJiraIssueDialog model={model as any} /></PortalContainerContext.Provider> : null}
  </div>
}

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
async function until(predicate: () => boolean, label: string) {
  const deadline = performance.now() + 5000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(`Timed out: ${label}`)
    await paint()
  }
}
function controls(frame: HTMLElement) {
  const body = frame.querySelector<HTMLTextAreaElement>('textarea[placeholder="What\'s going on?"]')
  const create = [...frame.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === 'Create issue')
  const standard = frame.querySelector<HTMLInputElement>('input[placeholder="Enter Standard description"]')
  check(body && create, 'Actual Jira dialog did not render')
  return { body, create, standard }
}
async function edit(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  await paint()
}
async function ready(frame: HTMLElement) {
  await until(() => active?.model.newJiraIssueOpen &&
    active.model.jiraCreateFields.length > 0 && !active.model.jiraCreateFieldsLoading &&
    !!frame.querySelector('textarea') &&
    [...frame.querySelectorAll('button')].some(button => button.textContent?.trim() === 'Create issue'), 'open dialog and create metadata')
}

async function verifyStandard(frame: HTMLElement, requiredMapped: boolean) {
  await ready(frame)
  let { body, create, standard } = controls(frame)
  check((body.getAttribute('aria-required') === 'true') === requiredMapped, 'Mapped body required state differs from metadata')
  check(standard && create.disabled, 'Required standard description must be an independent visible input')
  await edit(standard, standardText)
  check(!controls(frame).create.disabled, 'Both filled descriptions should permit creation')
  await edit(body, '')
  check(controls(frame).create.disabled === requiredMapped, 'Optional mapped body must not become required')
  await edit(body, bodyText)
  await edit(standard, '')
  check(controls(frame).create.disabled, 'Clearing required standard description must disable creation')
  await edit(standard, standardText)
  controls(frame).create.click()
  await until(() => submitted.length === 1 && !active.model.newJiraIssueSubmitting && !active.model.newJiraIssueOpen, 'real creation hook submission')
  check(submitted[0].siteId === project.siteId, 'Submission must use target project site')
  check(submitted[0].description === bodyText, 'Body must remain separate from standard description')
  check(submitted[0].customFields?.description === standardText, 'Submission lost required standard description')
  check(!Object.hasOwn(submitted[0].customFields, mapped), 'Mapped body must not be submitted twice')
  toast.dismiss()
  active.reopen()
  await ready(frame)
  await edit(controls(frame).standard!, standardText)
  check(!controls(frame).create.disabled, 'Restored visual proof must show a valid filled form')
}

async function verifySingleBody(frame: HTMLElement, defaultMapping: boolean) {
  await ready(frame)
  let { body, create, standard } = controls(frame)
  check(!standard && !create.disabled, 'Single body form must keep one editor and remain creatable')
  const requiredBody = !defaultMapping || fixed
  check((body.getAttribute('aria-required') === 'true') === requiredBody, 'Body requirement must follow the actual host metadata')
  await edit(body, '')
  check(controls(frame).create.disabled === requiredBody, 'Empty body must honor the current default or mapped requirement')
  await edit(body, bodyText)
  controls(frame).create.click()
  await until(() => submitted.length === 1 && !active.model.newJiraIssueSubmitting && !active.model.newJiraIssueOpen, 'single body submission')
  check(submitted[0].description === bodyText, 'Single body submission changed the body')
  check(!submitted[0].customFields || !Object.hasOwn(submitted[0].customFields, 'description'), 'Screen without separate standard field must not invent a custom description value')
  check(active.model.newJiraIssueTargetProject.siteId === project.siteId, 'All-sites project routing changed')
  toast.dismiss()
  active.reopen()
  await ready(frame)
  check(!controls(frame).create.disabled, `${defaultMapping ? 'Default' : 'Mapped-only'} body control changed`)
}

async function verifyMappingChanges(frame: HTMLElement) {
  await ready(frame)
  const initialRequests = requests.length
  const initialTypes = issueTypeRequests
  const originalInput = frame.querySelector<HTMLInputElement>('input[placeholder="Enter Issue details"]')
  check(originalInput, 'Unmapped required custom input must initially be visible')
  await edit(originalInput, 'Existing custom value')
  active.changeOtherSite()
  await paint()
  check(requests.length === initialRequests, 'Unrelated site configuration must not reload this project')
  check(active.model.newJiraIssueCustomFieldValues[mapped] === 'Existing custom value', 'Unrelated status update cleared typed fields')
  holdMetadata = true
  active.changeMapping(mapped)
  await paint()
  await until(() => requests.length === initialRequests + 1, 'required mapping refresh')
  check(active.model.jiraCreateFieldsLoading, 'Create fields should be loading during mapping refresh')
  check(controls(frame).create.disabled, 'Create must be disabled while mapped metadata is pending')
  active.changeMapping(optional)
  await until(() => requests.length === initialRequests + 2, 'optional mapping refresh')
  check(requests.at(-1)!.mapping === optional, 'Optional mapped fields must trigger metadata reload too')
  requests.at(-1)!.resolve()
  await ready(frame)
  check(active.model.jiraCreateFields.find(field => field.isDescription)?.key === optional, 'Newest mapped metadata was not adopted')
  requests.at(-2)!.resolve()
  await paint()
  check(active.model.jiraCreateFields.find(field => field.isDescription)?.key === optional, 'Late prior response overwrote the new mapping')
  check(Object.keys(active.model.newJiraIssueCustomFieldValues).length === 0, 'Mapping change retained stale custom body values')
  check(active.model.newJiraIssueBody === bodyText && active.model.newJiraIssueTitle === titleText, 'Mapping change discarded body or title')
  check(issueTypeRequests === initialTypes && active.model.newJiraIssueTargetType.id === '1', 'Mapping change reset the issue type')
  const currentInput = frame.querySelector<HTMLInputElement>('input[placeholder="Enter Issue details"]')
  check(currentInput, 'Previously mapped required field must become an ordinary required input')
  await edit(currentInput, 'Independent required details')
  check(!controls(frame).create.disabled, 'Latest metadata should permit a complete form')
}

async function verifyStaleSite(frame: HTMLElement, kind: 'changed' | 'default' | 'absent') {
  await ready(frame)
  const initialRequests = requests.length
  const requiredInput = () => frame.querySelector<HTMLInputElement>('input[placeholder="Enter Issue details"]')
  check(active.model.newJiraIssueDescriptionField === mapped, 'Cached mapping must remain stale throughout this fixture')
  check(Boolean(requiredInput()) === fixed, fixed
    ? 'Fresh metadata must expose the formerly mapped required field'
    : 'Expected preceding source to hide the old mapped required field')
  check(Boolean(controls(frame).standard) === (kind !== 'default' || !fixed), 'Standard description must follow the fresh mapping rather than cached site settings')
  check((controls(frame).body.getAttribute('aria-required') === 'true') === (kind === 'changed' || (kind === 'default' && fixed)), 'Fresh body requirement must be rendered correctly')
  await paint()
  check(requests.length === initialRequests, 'Adopting metadata must not feed back into the reload dependency')
  if (controls(frame).standard) await edit(controls(frame).standard!, standardText)
  if (fixed) {
    check(controls(frame).create.disabled, 'The exposed required field must block submission until filled')
    await edit(requiredInput()!, 'Independent required details')
  }
  check(!controls(frame).create.disabled, 'Complete visible form should be creatable')
  controls(frame).create.click()
  await until(() => submitted.length === 1 && !active.model.newJiraIssueSubmitting && !active.model.newJiraIssueOpen, 'stale-site real creation hook submission')
  const packet = submitted[0]
  check(packet.description === bodyText && packet.siteId === project.siteId, 'Body or target site changed')
  const expectedIndependent = {
    type: 'doc', version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Independent required details' }] }]
  }
  check(fixed
    ? JSON.stringify(packet.customFields?.[mapped]) === JSON.stringify(expectedIndependent)
    : !Object.hasOwn(packet.customFields ?? {}, mapped),
  `Actual submission must carry the complete independent-field ADF or omit the unavailable field: ${JSON.stringify(packet.customFields?.[mapped])}`)
  check(packet.customFields?.description === (kind === 'default' && fixed ? undefined : standardText), 'Standard description submission does not match the effective mapping')
  check(!packet.customFields || !Object.hasOwn(packet.customFields, optional), 'The current mapped body must not also be sent as a custom value')
  toast.dismiss()
  active.reopen()
  await ready(frame)
  if (controls(frame).standard) await edit(controls(frame).standard!, standardText)
  if (fixed) await edit(requiredInput()!, 'Independent required details')
  check(!controls(frame).create.disabled, 'Restored evidence form must remain complete')
  check(active.model.newJiraIssueDescriptionField === mapped, 'Metadata must not mutate cached configuration or its reload key')
}

export const dualOptional = defineFixture({ width: 760, setup: () => setup('dualOptional', mapped), render: () => <Review initialMapping={mapped} />, interact: frame => verifyStandard(frame, false) })
export const dualRequired = defineFixture({ width: 760, setup: () => setup('dualRequired', mapped), render: () => <Review initialMapping={mapped} />, interact: frame => verifyStandard(frame, true) })
export const noStandard = defineFixture({ width: 760, setup: () => setup('noStandard', mapped), render: () => <Review initialMapping={mapped} />, interact: frame => verifySingleBody(frame, false) })
export const defaultDescription = defineFixture({ width: 760, setup: () => setup('default', 'description'), render: () => <Review initialMapping="description" />, interact: frame => verifySingleBody(frame, true) })
export const mappingChanges = defineFixture({ width: 760, setup: () => setup('mappingChanges', 'description'), render: () => <Review initialMapping="description" />, interact: verifyMappingChanges })
export const staleChanged = defineFixture({ width: 760, setup: () => setup('staleChanged', optional), render: () => <Review initialMapping={mapped} />, interact: frame => verifyStaleSite(frame, 'changed') })
export const staleDefault = defineFixture({ width: 760, setup: () => setup('staleDefault', 'description'), render: () => <Review initialMapping={mapped} />, interact: frame => verifyStaleSite(frame, 'default') })
export const staleAbsent = defineFixture({ width: 760, setup: () => setup('staleAbsent', optional), render: () => <Review initialMapping={mapped} />, interact: frame => verifyStaleSite(frame, 'absent') })
export const legacyNoMarkers = defineFixture({ width: 760, setup: () => setup('legacyNoMarkers', mapped), render: () => <Review initialMapping={mapped} />, interact: frame => verifyStandard(frame, false) })
export const legacyMarked = defineFixture({ width: 760, setup: () => setup('legacyMarked', optional), render: () => <Review initialMapping={mapped} />, interact: frame => verifyStaleSite(frame, 'changed') })
