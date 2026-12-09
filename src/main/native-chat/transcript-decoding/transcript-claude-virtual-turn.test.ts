import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { mergeNativeChatLiveSession } from '../../../shared/native-chat/transcript/streaming/native-chat-live-status'
import { readNativeChatTranscriptTail } from '../transcript-tail-reader'

it('keeps a Claude Code Mode turn working through its virtual tool rows until the real reply', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-claude-virtual-turn-'))
  const filePath = join(root, 'session.jsonl')
  const startedAt = Date.parse('2026-12-09T06:00:00.000Z')
  // Claude Code 2.1.332 records this synthetic tool envelope when a REPL script finishes.
  // It is activity within the user turn, not the end of that turn (issue #61642).
  const records = [
    {
      type: 'user',
      uuid: 'prompt-code-mode',
      timestamp: new Date(startedAt).toISOString(),
      message: { role: 'user', content: 'Run two scripts, with a longer second script.' }
    },
    {
      type: 'assistant',
      uuid: 'virtual-first-script',
      isVirtual: true,
      timestamp: new Date(startedAt + 3000).toISOString(),
      message: {
        role: 'assistant',
        model: '<synthetic>',
        stop_reason: 'stop_sequence',
        content: [
          {
            type: 'tool_use',
            id: 'repl_first_bash',
            name: 'Bash',
            input: { command: 'printf completed' }
          }
        ]
      }
    }
  ]
  const read = async () => {
    const tail = await readNativeChatTranscriptTail({
      agent: 'claude',
      sessionId: 'code-mode-session',
      filePath,
      limit: 20
    })
    if ('error' in tail) {
      throw new Error(tail.error)
    }
    return {
      tail,
      live: mergeNativeChatLiveSession({
        agent: 'claude',
        sessionId: 'code-mode-session',
        messages: tail.messages,
        hookState: 'working',
        stateStartedAt: startedAt,
        transcriptLifecycle: tail.lifecycle
      })
    }
  }
  try {
    await writeFile(filePath, `${records.map((record) => JSON.stringify(record)).join('\n')}\n`)
    const active = await read()
    expect(active.tail.lifecycle).toMatchObject({ state: 'working', turnId: 'prompt-code-mode' })
    expect(active.live).toMatchObject({ status: 'working', hookWorking: true })
    expect(active.tail.messages.flatMap((message) => message.blocks)).toContainEqual({
      type: 'tool-call',
      name: 'Bash',
      callId: 'repl_first_bash',
      input: { command: 'printf completed' }
    })

    await appendFile(
      filePath,
      `${JSON.stringify({
        type: 'assistant',
        uuid: 'real-final-answer',
        timestamp: new Date(startedAt + 70000).toISOString(),
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'Both scripts finished.' }]
        }
      })}\n`
    )
    const finished = await read()
    expect(finished.tail.lifecycle).toMatchObject({
      state: 'completed',
      turnId: 'real-final-answer'
    })
    expect(finished.live).toMatchObject({ status: 'ready', hookWorking: false })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
