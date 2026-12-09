import { useRef, useState } from 'react'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import {
  makeFolderWorkspace,
  makeUnifiedTab
} from '../../../worktree-jump/worktree-jump-palette-test-fixtures'
import { deriveComposerAutocomplete } from '../../../../../../shared/native-chat/input/composer/native-chat-composer-autocomplete'
import { NativeChatComposerField } from '../editor/NativeChatComposerField'
import type { NativeChatComposerInput } from '../editor/native-chat-composer-input'
import { useNativeChatPickerCompletion } from './use-native-chat-picker-completion'
import { useNativeChatComposerMentions } from '../../native-chat-composer-room'
import { NativeChatRoomContext } from '../../native-chat-room-context'
import type { NativeChatComposerRoom } from '../native-chat-composer-types'
import { useNativeChatStoreAppearanceStyle } from '../../appearance/use-native-chat-store-appearance-style'

const WORKSPACE = 'folder:planner'
const TAB = 'planner-chat'
const HOME = '/home/example/.orca/bots/planner'
const noop = () => {}
const ime = { isComposing: () => false, ownsKeyDown: () => false, reset: noop, setComposing: noop }
const BOT_ROOM: NativeChatComposerRoom = {
  withFiles: true,
  placeholder: 'Ask anything, @ or /',
  mentions: [{ name: 'Researcher', key: 'researcher', icon: null }]
}

function file(filePath: string, overrides: Partial<OpenFile> = {}): OpenFile {
  return {
    id: filePath,
    filePath,
    relativePath: filePath,
    worktreeId: WORKSPACE,
    language: 'markdown',
    isDirty: false,
    mode: 'edit',
    ...overrides
  }
}

let resetComposer = () => {}
let prepareCaret = () => {}

function OpenFilesComposer({ worktreeId }: { worktreeId: string }): React.JSX.Element {
  const withBots = false
  const appearance = useNativeChatStoreAppearanceStyle()
  const [draft, setDraft] = useState('Ask about @')
  const [caret, setCaret] = useState(draft.length)
  const [activeSuggestion, setActiveSuggestion] = useState(0)
  const input = useRef<NativeChatComposerInput>(null)
  prepareCaret = () => input.current?.setSelectionRange('Ask about @'.length, 'Ask about @'.length)
  resetComposer = () => {
    if (input.current) input.current.value = 'Ask about @'
    prepareCaret()
    setDraft('Ask about @')
    setCaret('Ask about @'.length)
  }
  const disabledRef = useRef(false)
  const skillOriginRef = useRef<string | null>(null)
  const autocomplete = deriveComposerAutocomplete(draft, caret, [])
  const completion = useNativeChatPickerCompletion({
    agent: 'claude',
    terminalTabId: TAB,
    draft,
    caret,
    autocomplete,
    disabledRef,
    skillOriginRef,
    textareaRef: input,
    isComposing: ime.isComposing,
    setDraft,
    setCaret,
    setActiveSuggestion,
    clearDismissed: noop
  })
  const mentions = useNativeChatComposerMentions(
    withBots ? BOT_ROOM : undefined,
    draft,
    { autocomplete, completeMention: completion.completeMention },
    { terminalTabId: TAB, structuredWorktreeId: worktreeId, caret }
  )
  return (
    <div
      className="native-chat-appearance bg-chat-canvas px-4 pb-4"
      data-fixture-draft={draft}
      data-fixture-files={JSON.stringify(mentions.mentionFiles.files)}
      data-fixture-loading={String(mentions.mentionFiles.loading)}
      data-fixture-failed={String(mentions.mentionFiles.failed)}
      style={{ ...appearance, paddingTop: 320 }}
    >
      <NativeChatRoomContext.Provider value={mentions.roomContext}>
        <NativeChatComposerField
          draftScopeKey="fixture:open-file-mentions"
          textareaRef={input}
          draft={draft}
          disabled={false}
          hasPty
          canSend
          autocomplete={autocomplete}
          mentionFiles={mentions.mentionFiles}
          activeSuggestion={activeSuggestion}
          notices={[]}
          imageAttachments={[]}
          sendButtonDisabled={false}
          isWorking={false}
          hasDraft
          attachDisabled={false}
          dictationDisabled={false}
          isDictating={false}
          isDictationHoldMode={false}
          imeEnterGesture={ime}
          onDraftChange={(value, element) => {
            setDraft(value)
            setCaret(element.selectionStart ?? value.length)
          }}
          onTextareaSelect={(element) => setCaret(element.selectionStart ?? element.value.length)}
          onKeyDown={noop}
          onImeSettled={noop}
          onPaste={noop}
          pickerListboxId="open-file-mentions"
          onChoosePickerItem={completion.completeItem}
          onRetrySkills={noop}
          onChooseMentionFile={mentions.chooseMention}
          onHoverMentionOption={setActiveSuggestion}
          onRemoveImageAttachment={noop}
          onAttach={noop}
          onDictationToggle={noop}
          onDictationHoldStart={noop}
          onDictationHoldEnd={noop}
          onSend={noop}
          sessionOptionsSurface={null}
          sessionOptionsSnapshot={[]}
        />
      </NativeChatRoomContext.Provider>
    </div>
  )
}

type Scene = {
  name: string
  root: string
  launch: string
  floating?: boolean
  open: string[]
  listed: string[]
  after: string[]
  pick?: string
  draft?: string
}
const mode = import.meta.env.VITE_MENTION_REVIEW_MODE
const outside = '/home/example/notes/Project brief.md'
const waitFor = async (read: () => boolean, label: string) => {
  for (let i = 0; i < 180; i++) {
    if (read()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('Timed out: ' + label)
}
const equal = (actual: unknown, expected: unknown, label: string) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(label + ': ' + JSON.stringify({ actual, expected }))
  }
}
function scene(config: Scene) {
  const worktreeId = config.floating ? 'global-floating-terminal' : WORKSPACE
  let requestedListing = false
  return defineFixture({
    width: 390,
    store: {
      activeWorktreeId: worktreeId,
      activeWorkspaceExecutionHostId: 'local',
      floatingWorkspacePath: config.root,
      folderWorkspaces: config.floating
        ? []
        : [
            makeFolderWorkspace({
              id: 'planner',
              folderPath: config.root,
              executionHostId: 'local'
            })
          ],
      unifiedTabsByWorktree: {
        [worktreeId]: [
          {
            ...makeUnifiedTab(TAB, worktreeId, 'planner-session', 'Planner'),
            contentType: 'agent-session',
            agentSessionAgent: 'claude',
            executionHostId: 'local'
          }
        ]
      },
      structuredSessionLaunchDirectoryByTabId: {
        [TAB]: { sessionId: 'planner-session', launchDirectory: config.launch }
      },
      openFiles: [
        ...config.open.map((path) => file(path, { worktreeId })),
        file('/srv/notes/Remote plan.md', { worktreeId, runtimeEnvironmentId: 'example-remote' }),
        file('/home/example/notes/Deleted.md', { worktreeId, externalMutation: 'deleted' }),
        file('/home/example/notes/Untitled.md', { worktreeId, isUntitled: true })
      ]
    },
    setup: () => {
      requestedListing = false
      window.api.fs.listFiles = async () => {
        requestedListing = true
        return config.listed
      }
    },
    render: () => <OpenFilesComposer worktreeId={worktreeId} />,
    interact: async (frame) => {
      const root = () => frame.querySelector<HTMLElement>('[data-fixture-draft]')!
      await waitFor(
        () => requestedListing && root()?.dataset.fixtureLoading === 'false',
        config.name + ' listing'
      )
      equal(root().dataset.fixtureFailed, 'false', config.name + ' list failure')
      const paths = () => JSON.parse(root().dataset.fixtureFiles!) as string[]
      equal([...paths()].sort(), [...config.after].sort(), config.name + ' paths')
      const initialPaths = paths()
      if (config.pick) {
        const index = initialPaths.indexOf(config.pick)
        if (index < 0) throw new Error('Missing selected path: ' + config.pick)
        const option = frame.ownerDocument.getElementById('open-file-mentions-option-' + index)
        if (!option) throw new Error('Missing real picker option: ' + config.pick)
        prepareCaret()
        option.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerType: 'mouse',
            isPrimary: true
          })
        )
        await waitFor(
          () => root().dataset.fixtureDraft!.trim() === config.draft,
          config.name + ' selection'
        )
        equal(root().dataset.fixtureDraft!.trim(), config.draft, config.name + ' inserted token')
        resetComposer()
        await waitFor(
          () =>
            root().dataset.fixtureDraft === 'Ask about @' && paths().length === initialPaths.length,
          config.name + ' reopened menu'
        )
      }
      frame.dataset.mentionProof = JSON.stringify({
        mode,
        scenario: config.name,
        paths: initialPaths,
        selected: config.draft ?? null
      })
      console.info('MENTION_PROOF ' + frame.dataset.mentionProof)
    }
  })
}
export const ordinarySubfolder = scene({
  name: 'ordinarySubfolder',
  root: HOME,
  launch: HOME + '/work',
  open: [outside, HOME + '/AGENTS.md', HOME + '/work/tasks.md'],
  listed: ['AGENTS.md', 'README.md', 'work/tasks.md'],
  after: [outside, 'AGENTS.md', 'work/tasks.md', 'README.md', 'work/'],
  pick: 'AGENTS.md',
  draft: 'Ask about @../AGENTS.md'
})
export const floatingSubfolder = scene({
  name: 'floatingSubfolder',
  root: HOME,
  launch: HOME + '/work',
  floating: true,
  open: [outside, HOME + '/AGENTS.md', HOME + '/work/tasks.md'],
  listed: ['AGENTS.md', 'README.md', 'work/tasks.md'],
  after: [outside, HOME + '/AGENTS.md', 'tasks.md', HOME + '/README.md', HOME + '/work/'],
  pick: HOME + '/README.md',
  draft: 'Ask about @' + HOME + '/README.md'
})
export const windowsIdentity = scene({
  name: 'windowsIdentity',
  root: 'C:\\repo',
  launch: 'C:\\repo\\work',
  open: ['C:\\repo\\README.md'],
  listed: ['readme.md', 'other.md'],
  after: ['README.md', 'other.md'],
  pick: 'README.md',
  draft: 'Ask about @../README.md'
})
export const posixCaseSensitive = scene({
  name: 'posixCaseSensitive',
  root: '/repo',
  launch: '/repo',
  open: ['/repo/README.md'],
  listed: ['README.md', 'readme.md', 'other.md'],
  after: ['README.md', 'readme.md', 'other.md'],
  pick: 'readme.md',
  draft: 'Ask about @readme.md'
})
export const posixLiteralBackslash = scene({
  name: 'posixLiteralBackslash',
  root: '/repo',
  launch: '/repo',
  open: ['/repo/dir\\Name.md'],
  listed: ['dir\\Name.md', 'dir/Name.md'],
  after: ['dir\\Name.md', 'dir/Name.md', 'dir/']
})
export const wslCaseSensitive = scene({
  name: 'wslCaseSensitive',
  root: '\\\\wsl.localhost\\Ubuntu\\repo',
  launch: '\\\\wsl.localhost\\Ubuntu\\repo',
  open: ['\\\\wsl$\\Ubuntu\\repo\\README.md'],
  listed: ['README.md', 'readme.md'],
  after: ['README.md', 'readme.md'],
  pick: 'readme.md',
  draft: 'Ask about @readme.md'
})

export const differentFloatingRoots = scene({
  name: 'differentFloatingRoots',
  root: '/repo/new',
  launch: '/repo/old',
  floating: true,
  open: ['/repo/old/README.md'],
  listed: ['README.md', 'notes/guide.md'],
  after: ['README.md', '/repo/new/README.md', '/repo/new/notes/guide.md', '/repo/new/notes/'],
  pick: '/repo/new/README.md',
  draft: 'Ask about @/repo/new/README.md'
})
export const floatingLiteralBackslash = scene({
  name: 'floatingLiteralBackslash',
  root: '/repo/list',
  launch: '/repo/pinned',
  floating: true,
  open: ['/repo/pinned/notes.md'],
  listed: ['dir\\Name.md', 'other.md'],
  after: ['notes.md', '/repo/list/dir\\Name.md', '/repo/list/other.md'],
  pick: '/repo/list/dir\\Name.md',
  draft: 'Ask about @/repo/list/dir\\Name.md'
})
