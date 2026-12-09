import { useState } from 'react'
import { defineFixture } from '@/component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import { usePersistedUIWriter } from '@/app-shell/storage/use-persisted-ui-writer'
import { getDefaultUIState } from '../../../../../../shared/orca-profiles/constants'
import type { PersistedUIState } from '../../../../../../shared/orca-profiles/persisted-ui-state-types'
import { CreateHostedReviewComposer } from './CreateHostedReviewComposer'

const fixed = import.meta.env.VITE_COMPOSER_REVIEW_MODE === 'after'
const generationFailure = 'Could not generate review details. Check your connection and retry.'
const creationFailure = 'Could not create the review. Check your connection and retry.'
const searchFailure = 'Could not load base branches. Retry the search.'
const paint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}

async function until(predicate: () => boolean, label: string) {
  const deadline = performance.now() + 5000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(`Timed out: ${label}`)
    await paint()
  }
}

let active: {
  rejectGeneration: () => void
  otherFailures: () => void
}

function Composer({ persistent = false }: { persistent?: boolean }) {
  const storedCollapsed = useAppStore((s) => s.sourceControlReviewComposerCollapsed)
  const [localCollapsed, setLocalCollapsed] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [baseSearchError, setBaseSearchError] = useState<string | null>(null)
  const [title, setTitle] = useState('Keep sample cards visible')
  const [body, setBody] = useState('Preserve this draft while the composer is folded.')
  active = {
    rejectGeneration() {
      setGenerating(false)
      setGenerateError(generationFailure)
    },
    otherFailures() {
      setGenerating(false)
      setGenerateError(null)
      setCreateError(creationFailure)
      setBaseSearchError(searchFailure)
    }
  }
  return (
    <CreateHostedReviewComposer
      provider="gitlab"
      collapsed={persistent ? storedCollapsed : localCollapsed}
      onCollapsedChange={
        persistent
          ? useAppStore.getState().setSourceControlReviewComposerCollapsed
          : setLocalCollapsed
      }
      branch="feature/sample-cards"
      base="main"
      setBase={() => {}}
      repoDefaultBase="main"
      title={title}
      setTitle={setTitle}
      body={body}
      setBody={setBody}
      draft={false}
      setDraft={() => {}}
      stackedCreationSupported={false}
      stackParentReview={null}
      baseQuery=""
      setBaseQuery={() => {}}
      baseResults={[]}
      setBaseResults={() => {}}
      baseSearchPending={false}
      baseSearchError={baseSearchError}
      aiGenerationEnabled
      generating={generating}
      generateDisabled={false}
      generateError={generateError}
      createError={createError}
      isCreating={false}
      primaryAction={{ disabled: false, title: 'Create MR' }}
      onGenerate={() => {
        setGenerateError(null)
        setCreateError(null)
        setBaseSearchError(null)
        setGenerating(true)
      }}
      onCancelGenerate={() => setGenerating(false)}
      onPrimaryAction={() => {}}
    />
  )
}

function PersistedComposer() {
  usePersistedUIWriter()
  return <Composer persistent />
}

function toggle(frame: HTMLElement) {
  const button = [...frame.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find(
    (button) => button.textContent?.includes('New MR')
  )
  check(button, 'Real composer disclosure did not render')
  return button
}

function generate(frame: HTMLElement) {
  const button = [...frame.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent?.trim() === 'Generate'
  )
  check(button, 'Real Generate action did not render')
  return button
}

function errorRegion(frame: HTMLElement) {
  return frame.querySelector<HTMLElement>(
    'div[role="status"][aria-live="polite"][aria-atomic="true"]'
  )
}

function exposed(region: HTMLElement) {
  for (let element: HTMLElement | null = region; element; element = element.parentElement) {
    const style = getComputedStyle(element)
    check(
      !element.hidden && element.getAttribute('aria-hidden') !== 'true',
      'Live region is hidden from accessibility'
    )
    check(
      style.display !== 'none' && style.visibility !== 'hidden',
      'Live region has a hidden ancestor'
    )
  }
}

export const errors = defineFixture({
  width: 220,
  render: () => <Composer />,
  interact: async (frame) => {
    const initial = errorRegion(frame)
    check(fixed ? initial !== null : initial === null, 'Unexpected initial live-region baseline')
    if (initial) {
      check(initial.textContent === '', 'Error live region must initially be empty')
      exposed(initial)
    }
    generate(frame).click()
    await until(
      () => toggle(frame).getAttribute('aria-expanded') === 'true',
      'Generate opens the composer'
    )
    toggle(frame).click()
    await until(
      () => toggle(frame).getAttribute('aria-expanded') === 'false',
      'Fold while generation is pending'
    )
    check(
      [...frame.querySelectorAll('p[role="status"]')].some(
        (element) =>
          element.getClientRects().length > 0 && element.textContent?.includes('Generating')
      ),
      'Pending generation must remain visible'
    )
    active.rejectGeneration()
    await until(
      () => frame.textContent?.includes(generationFailure) === true,
      'Generation failure response'
    )
    const failed = errorRegion(frame)
    check(
      fixed ? failed === initial && failed?.textContent === generationFailure : failed === null,
      'Failure must update the already-mounted polite region'
    )
    if (failed) exposed(failed)
    check(
      [...frame.querySelectorAll('p')].some(
        (element) =>
          element.getClientRects().length > 0 && element.textContent === generationFailure
      ),
      'Folded failure must actually be visible'
    )
    check(
      toggle(frame).getAttribute('aria-expanded') === 'false',
      'Failure must not reopen the composer'
    )
    generate(frame).click()
    await until(
      () => toggle(frame).getAttribute('aria-expanded') === 'true',
      'Retry reopens the composer'
    )
    if (initial)
      check(
        errorRegion(frame) === initial && initial.textContent === '',
        'Expanded/retried form must clear the same error region'
      )
    const stop = [...frame.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Stop'
    )
    check(stop, 'Actual Stop action must remain available')
    stop.click()
    await until(
      () => frame.querySelector<HTMLInputElement>('input')?.value === 'Keep sample cards visible',
      'Stopped generation reveals preserved draft'
    )
    const title = frame.querySelector<HTMLInputElement>('input')
    check(title?.value === 'Keep sample cards visible', 'Fold/unfold must preserve the draft title')
    toggle(frame).click()
    await until(
      () => toggle(frame).getAttribute('aria-expanded') === 'false',
      'Fold before other failures'
    )
    active.otherFailures()
    await until(
      () =>
        frame.textContent?.includes(creationFailure) === true &&
        frame.textContent?.includes(searchFailure) === true,
      'Creation and base-search failures'
    )
    if (initial) {
      check(
        errorRegion(frame) === initial && initial.textContent === creationFailure + searchFailure,
        'All folded errors must use the stable region'
      )
      exposed(initial)
    }
    console.info(
      'COMPOSER_REVIEW',
      JSON.stringify({
        mode: fixed ? 'after' : 'before',
        case: 'folded-errors',
        stablePoliteRegion: fixed,
        generationAndOtherErrorsVisible: true,
        draftPreserved: true
      })
    )
  }
})

type Write = { value: boolean; complete: () => Promise<void> }
let writes: Write[] = []
let persistToBrowser: typeof window.api.ui.set | undefined

function setupPersistence() {
  writes = []
  const save = (persistToBrowser ??= window.api.ui.set.bind(window.api.ui))
  void save({ sourceControlReviewComposerCollapsed: true })
  const deferWrite: typeof window.api.ui.set = (updates) => {
    const value = updates.sourceControlReviewComposerCollapsed
    if (typeof value !== 'boolean') return save(updates)
    const deferred = Promise.withResolvers<void>()
    const captured = structuredClone(updates)
    writes.push({
      value,
      complete: async () => {
        await save(captured)
        deferred.resolve()
      }
    })
    return deferred.promise
  }
  window.api.ui.set = deferWrite
  window.api.ui.setWithAck = deferWrite
  useAppStore.getState().hydratePersistedUI(getDefaultUIState())
}

function snapshot(collapsed: boolean) {
  return {
    ...getDefaultUIState(),
    sourceControlReviewComposerCollapsed: collapsed
  } satisfies PersistedUIState
}

export const persistence = defineFixture({
  width: 220,
  setup: setupPersistence,
  render: () => <PersistedComposer />,
  interact: async (frame) => {
    check(
      toggle(frame).getAttribute('aria-expanded') === 'false',
      'Saved collapsed preference must hydrate'
    )
    toggle(frame).click()
    await until(() => toggle(frame).getAttribute('aria-expanded') === 'true', 'Local open')
    // Let the actual debounced writer start, then close back to the old baseline before its ack.
    await until(() => writes.some((write) => write.value === false), 'First real preference write')
    const first = writes.find((write) => write.value === false)!
    toggle(frame).click()
    await until(
      () => toggle(frame).getAttribute('aria-expanded') === 'false',
      'Local close during open write'
    )
    useAppStore.getState().hydratePersistedUI(snapshot(false), 'sync')
    await paint()
    const stayedClosed = toggle(frame).getAttribute('aria-expanded') === 'false'
    check(stayedClosed === fixed, 'Late open snapshot must not undo a newer local close')
    if (!fixed) {
      for (const write of [...writes]) await write.complete()
      console.info(
        'COMPOSER_REVIEW',
        JSON.stringify({
          mode: 'before',
          case: 'preference-race',
          lateOpenSnapshotReopenedComposer: true
        })
      )
      return
    }
    await first.complete()
    await until(
      () => writes.some((write) => write.value === true),
      'Trailing close persisted by the actual writer'
    )
    const closing = writes.find((write) => write.value === true)!
    useAppStore.getState().hydratePersistedUI(snapshot(false), 'sync')
    await paint()
    check(
      toggle(frame).getAttribute('aria-expanded') === 'false',
      'Repeated old snapshot must not replace pending close'
    )
    await closing.complete()
    useAppStore.getState().hydratePersistedUI(snapshot(true), 'sync')
    await paint()
    check(
      (await window.api.ui.get()).sourceControlReviewComposerCollapsed === true,
      'Acknowledged close must survive an actual browser-storage reread'
    )
    // With all writes acknowledged, a genuinely new peer preference must still hydrate.
    useAppStore.getState().hydratePersistedUI(snapshot(false), 'sync')
    await until(
      () => toggle(frame).getAttribute('aria-expanded') === 'true',
      'Idle remote open is not permanently pinned'
    )
    toggle(frame).click()
    await until(
      () => writes.filter((write) => write.value === true).length === 2,
      'Final close write'
    )
    await writes.filter((write) => write.value === true)[1].complete()
    useAppStore.getState().hydratePersistedUI(snapshot(true), 'sync')
    await paint()
    check(toggle(frame).getAttribute('aria-expanded') === 'false', 'Final closed presentation')
    check(
      (await window.api.ui.get()).sourceControlReviewComposerCollapsed === true,
      'Final preference remains durable'
    )
    console.info(
      'COMPOSER_REVIEW',
      JSON.stringify({
        mode: 'after',
        case: 'preference-race',
        lateOpenSnapshotPreservedClose: true,
        trailingCloseDurable: true,
        idleRemoteUpdateAccepted: true
      })
    )
  }
})
