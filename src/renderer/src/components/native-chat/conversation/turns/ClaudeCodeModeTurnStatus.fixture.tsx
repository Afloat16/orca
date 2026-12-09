import { useState } from 'react'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { resolveNativeChatTerminalTurn } from '../../../../../../shared/native-chat/transcript/turns/native-chat-terminal-turn'
import { NativeChatUserBubble } from '../../messages/rows/NativeChatUserBubble'
import { NativeChatWorkingStatus } from './NativeChatWorkingStatus'

// These working values come from a real JSONL tail read and mergeNativeChatLiveSession,
// before/after excluding Code Mode's virtual assistant row from lifecycle detection.
// The active clock is rebased to capture time; the observed three-second interval is kept.
function CapturedTurn({ working }: { working: boolean }) {
  const [startedAt] = useState(() => Date.now() - 3000)
  const turn = resolveNativeChatTerminalTurn({
    isConversation: true,
    working,
    hookAwaitingInput: false,
    interrupted: false,
    hasPromptCard: false
  })
  return (
    <div className="native-chat-appearance flex min-h-40 flex-col gap-4 bg-chat-pane p-4">
      <div className="flex justify-end">
        <NativeChatUserBubble>Run two scripts, with a longer second script.</NativeChatUserBubble>
      </div>
      <NativeChatWorkingStatus
        startedAt={startedAt}
        workedSeconds={turn.turnActive ? undefined : 3}
      />
    </div>
  )
}

export const beforeFix = defineFixture({
  width: 440,
  render: () => <CapturedTurn working={false} />
})

export const afterFix = defineFixture({
  width: 440,
  render: () => <CapturedTurn working />
})
