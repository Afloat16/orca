import { GoogleToolError } from './google-api-client'

/** A requested key must identify one stored row before any part of the batch can be written. */
export function findUniqueUpsertRow(
  rows: readonly string[][],
  column: number,
  key: string | undefined
): number {
  let found = -1
  for (let index = 1; index < rows.length; index++) {
    if (rows[index]?.[column] !== key) {
      continue
    }
    if (found !== -1) {
      throw new GoogleToolError(
        `Multiple rows match key ${JSON.stringify(key)}. Use a unique key or write a specific range; nothing changed.`
      )
    }
    found = index
  }
  return found
}

export function requireUniqueUpsertKeys(keys: readonly string[], column: string): void {
  const seen = new Set<string>()
  for (const key of keys) {
    if (!key) {
      throw new GoogleToolError(`A row has no value in the key column ${column}.`)
    }
    if (seen.has(key)) {
      throw new GoogleToolError(
        `Duplicate input key ${JSON.stringify(key)}. Keep one input row per key; nothing changed.`
      )
    }
    seen.add(key)
  }
}
