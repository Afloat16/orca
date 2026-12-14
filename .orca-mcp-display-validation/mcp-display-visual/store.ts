import { useSyncExternalStore } from 'react'

let state = {
  isFullScreen: false,
  settingsSearchQuery: 'MCP',
  settings: { nativeChatMcpAppsAutoShow: false }
}
const listeners = new Set<() => void>()
export function useAppStore(selector: (value: typeof state) => unknown) {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    () => selector(state)
  )
}
export const useAppStateValue = useAppStore
export function updateSettings(updates: Record<string, unknown>) {
  state = { ...state, settings: { ...state.settings, ...updates } }
  for (const listener of listeners) listener()
}
export function settingsSnapshot() { return state.settings }
