export const WORKSPACE_START_DIR_ERROR =
  'Start directory must be a relative folder inside the workspace, without parent (..) segments.'

/** Store portable separators so the same automation can run on another host. */
export function normalizeWorkspaceStartDir(value: string): string | null {
  const path = value.trim().replace(/\\/g, '/')
  const parts = path.split('/')
  if (
    !path ||
    path.includes('\0') ||
    path.startsWith('/') ||
    /^[a-zA-Z]:/.test(path) ||
    parts.includes('..')
  ) {
    return null
  }
  return parts.filter((part) => part !== '' && part !== '.').join('/') || '.'
}

export function requireWorkspaceStartDir(value: string): string {
  const normalized = normalizeWorkspaceStartDir(value)
  if (normalized === null) {
    throw new Error(WORKSPACE_START_DIR_ERROR)
  }
  return normalized
}
