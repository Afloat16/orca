import { useRef } from 'react'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { NativeChatMarkdown } from '../../markdown/NativeChatMarkdown'
import { NativeChatTranscriptViewport } from '../../NativeChatTranscriptViewport'
import { NativeChatMarkdownImageOwnerContext } from './native-chat-markdown-image-owner'

const NAME = 'very_long_icon_filename_example.svg'
const PATH = `/fixture/${NAME}`
const CONTENT = [
  `[View ${NAME}](file://${PATH})`,
  ...Array.from({ length: 30 }, (_, index) =>
    `### Release note ${index + 1}\n\nThis is seeded conversation text below the image. It keeps the same assistant message in the viewport while the image crosses the visibility margin.`
  )
].join('\n\n')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect x="1" y="1" width="38" height="38" rx="4" fill="none" stroke="currentColor"/><path d="M10 20l6 6 14-14" fill="none" stroke="currentColor"/></svg>'
const OWNER = {
  fileLinkContext: { worktreeId: 'folder:fixture', worktreePath: '/fixture', runtimeEnvironmentId: null, sourceTabId: 'fixture-tab' },
  runtimeContext: { target: { kind: 'local' as const }, worktreeId: 'folder:fixture', worktreePath: '/fixture' },
  isVisible: true,
  sessionId: 'fixture-chat'
}
const SCROLL = {
  canAdjustToolRunScroll: () => false,
  adjustToolRunScroll: () => {},
  readerLeavesEnd: () => {}
}

function Transcript(): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  return (
    <NativeChatMarkdownImageOwnerContext value={OWNER}>
      <div className="native-chat-appearance flex h-[420px] flex-col bg-background text-chat-foreground">
        <NativeChatTranscriptViewport
          scrollRef={scrollRef}
          scrollerProps={{}}
          toolRunScroll={SCROLL}
          forwardedGesture={() => {}}
          showJump={false}
          onJump={() => {}}
        >
          <div data-fixture-message className="p-4">
            <NativeChatMarkdown content={CONTENT} variant="document" />
          </div>
        </NativeChatTranscriptViewport>
      </div>
    </NativeChatMarkdownImageOwnerContext>
  )
}

export const longFilename = defineFixture({
  width: 720,
  setup: () => {
    window.api.fs.readFile = async ({ filePath }) => {
      if (filePath !== PATH) throw new Error(`Unexpected fixture file read: ${filePath}`)
      return { content: btoa(SVG), isBinary: true, mimeType: 'image/svg+xml' }
    }
  },
  render: () => <Transcript />
})
