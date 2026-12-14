import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import {
  isToolCallBlock,
  type NativeChatBlock
} from '../../../../../shared/native-chat/native-chat-types'
import type {
  McpAppSnapshot,
  NativeChatMcpAppRef
} from '../../../../../shared/native-chat/mcp-apps/native-chat-mcp-app'
import {
  useNativeChatVisualOwner,
  type NativeChatVisualOwner
} from '../media/visuals/native-chat-visual-owner'
import { observeTranscriptVisibility } from '../media/images/native-chat-image-visibility'
import { useNativeChatPaneVisible } from '../pane/ownership/native-chat-pane-lifetime'
import { MCP_APP_RESERVED_HEIGHT, NativeChatMcpAppFrame } from './NativeChatMcpAppFrame'
import { readMcpAppDocument, type McpAppRow } from './mcp-app-requests'

let appVersion: Promise<string> | null = null
function readAppVersion(): Promise<string> {
  appVersion ??= Promise.resolve(window.api?.updater?.getVersion?.())
    .then((version) => (typeof version === 'string' && version.trim() ? version.trim() : 'unknown'))
    .catch(() => 'unknown')
  return appVersion
}

type Loaded = { snapshot: McpAppSnapshot; appVersion: string } | 'unavailable' | null

/** Mount near the viewport, then keep the frame mounted so the app's state survives scrolling away. */
function NativeChatMcpApp({
  owner,
  app,
  automaticallyShown
}: {
  owner: NativeChatVisualOwner
  app: NativeChatMcpAppRef
  automaticallyShown: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [near, setNear] = useState(false)
  const [loaded, setLoaded] = useState<Loaded>(null)
  const [opened, setOpened] = useState(0)
  const [explicitlyShown, setExplicitlyShown] = useState<boolean | null>(null)
  const expanded = explicitlyShown ?? automaticallyShown
  const isVisible = useNativeChatPaneVisible()
  // A failed read is tried again when the chat shows again, as well as from its button.
  // Collapsing also drops the old frame's snapshot so its late teardown cannot retire a reopened app.
  if ((!isVisible && loaded === 'unavailable') || (!expanded && loaded !== null)) {
    setLoaded(null)
  }
  const row = useMemo<McpAppRow>(
    () => ({ target: owner.target, sessionId: owner.sessionId, itemId: app.itemId }),
    [app.itemId, owner.sessionId, owner.target]
  )

  useEffect(() => {
    const element = boxRef.current
    if (!element || near || !expanded) {
      return
    }
    return observeTranscriptVisibility(element, (visible) => {
      if (visible) {
        setNear(true)
      }
    })
  }, [expanded, near])

  useEffect(() => {
    if (!expanded || !near || !isVisible || loaded) {
      return
    }
    let current = true
    void Promise.all([readMcpAppDocument(row), readAppVersion()]).then(
      ([snapshot, version]) => {
        if (current) {
          setLoaded(snapshot ? { snapshot, appVersion: version } : 'unavailable')
        }
      },
      () => {
        if (current) {
          setLoaded('unavailable')
        }
      }
    )
    return () => {
      current = false
    }
  }, [expanded, isVisible, loaded, near, row])

  if (!expanded) {
    return (
      <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs text-chat-foreground-faint">
        <span>
          {t('components.native-chat.mcpApp.title', '{{server}} app', { server: app.server })}
        </span>
        <Button
          size="xs"
          variant="ghost"
          aria-expanded={false}
          onClick={() => setExplicitlyShown(true)}
        >
          {t('components.native-chat.mcpApp.show', 'Show app')}
        </Button>
      </div>
    )
  }
  return (
    <div ref={boxRef} className="mt-1">
      {!automaticallyShown ? (
        <div className="mb-1 flex justify-end">
          <Button size="xs" variant="ghost" aria-expanded onClick={() => setExplicitlyShown(false)}>
            {t('components.native-chat.mcpApp.hide', 'Hide app')}
          </Button>
        </div>
      ) : null}
      {/* A hidden chat keeps no app running; showing it again starts the app anew. */}
      {loaded === 'unavailable' ? (
        <p className="flex items-center gap-2 text-xs text-chat-foreground-faint">
          {t('components.native-chat.mcpApp.unavailable', 'The {{server}} app is unavailable', {
            server: app.server
          })}
          <Button size="xs" variant="ghost" onClick={() => setLoaded(null)}>
            {t('components.native-chat.mcpApp.retry', 'Try again')}
          </Button>
        </p>
      ) : loaded ? (
        <NativeChatMcpAppFrame
          key={opened}
          onRetired={() => setLoaded((current) => (current === loaded ? null : current))}
          onReopen={() => setOpened((count) => count + 1)}
          row={row}
          app={app}
          snapshot={loaded.snapshot}
          appVersion={loaded.appVersion}
          themeScope={boxRef}
        />
      ) : (
        <div
          role="status"
          aria-label={t('components.native-chat.mcpApp.loading', 'Loading the {{server}} app', {
            server: app.server
          })}
          className="w-full rounded-md bg-muted/30"
          style={{ height: MCP_APP_RESERVED_HEIGHT }}
        />
      )}
    </div>
  )
}

/** A run's apps follow the display preference without opening the tool call. */
export function NativeChatMcpApps({
  blocks
}: {
  blocks: readonly NativeChatBlock[]
}): React.JSX.Element | null {
  const owner = useNativeChatVisualOwner()
  const automaticallyShown = useAppStore(
    (state) => state.settings?.nativeChatMcpAppsAutoShow !== false
  )
  const apps = useMemo(
    () => blocks.flatMap((block) => (isToolCallBlock(block) && block.mcpApp ? [block.mcpApp] : [])),
    [blocks]
  )
  if (!owner || apps.length === 0) {
    return null
  }
  return (
    <>
      {apps.map((app) => (
        <NativeChatMcpApp
          key={app.itemId}
          owner={owner}
          app={app}
          automaticallyShown={automaticallyShown}
        />
      ))}
    </>
  )
}
