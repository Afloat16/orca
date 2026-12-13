let revision = 0n
let closed = 0
const pendingNative = new Map<string, number>()

export const UPDATE_RESTART_WORK_CLOSED_MESSAGE =
  'This server is restarting for an update. Try again once it is back.'

/** A new start invalidates earlier impact reports even when it reuses a chat or terminal id. */
export function admitUpdateRestartWork(): boolean {
  if (closed > 0) {
    return false
  }
  revision += 1n
  return true
}

/** Cover acquisition through child publication, including direct client attach. */
export function admitUpdateRestartNativeWork(sessionId: string): (() => void) | undefined {
  if (!admitUpdateRestartWork()) {
    return undefined
  }
  pendingNative.set(sessionId, (pendingNative.get(sessionId) ?? 0) + 1)
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    const count = pendingNative.get(sessionId) ?? 0
    if (count <= 1) {
      pendingNative.delete(sessionId)
    } else {
      pendingNative.set(sessionId, count - 1)
    }
  }
}

export function pendingUpdateRestartNativeSessionIds(): string[] {
  return [...pendingNative.keys()]
}

export function updateRestartWorkRevision(): string {
  return revision.toString()
}

export function holdUpdateRestartWorkAdmission(): () => void {
  closed += 1
  let released = false
  return () => {
    if (!released) {
      released = true
      closed -= 1
    }
  }
}
