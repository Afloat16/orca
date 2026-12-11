import { promises as fs, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { importOneSource } from './filesystem-import-local'

it.each(['file', 'folder'])(
  'rolls back a %s import when the source is rewritten during copying, then permits retry',
  async (kind) => {
    const root = await fs.mkdtemp(join(tmpdir(), 'orca-changing-import-'))
    const sourceDir = join(root, 'source')
    const destDir = join(root, 'dest')
    const source = join(sourceDir, 'notes.txt')
    try {
      await fs.mkdir(sourceDir)
      await fs.mkdir(destDir)
      await fs.writeFile(source, 'old|old-tail')
      await fs.utimes(source, 1_700_000_000, 1_700_000_000)
      await fs.writeFile(join(destDir, 'keep.txt'), 'existing destination')
      const open = fs.open.bind(fs)
      vi.spyOn(fs, 'open').mockImplementation(async (...args) => {
        const handle = await open(...args)
        if (args[0] === source) {
          const readStream = handle.createReadStream.bind(handle)
          vi.spyOn(handle, 'createReadStream').mockImplementation((options) => {
            const stream = readStream({ ...options, highWaterMark: 4 })
            // Change a real file between streamed chunks, without relying on a timer race.
            stream.once('data', () => {
              writeFileSync(source, 'new|new-tail')
              utimesSync(source, 1_700_000_001, 1_700_000_001)
            })
            return stream
          })
        }
        return handle
      })

      const sourcePath = kind === 'folder' ? sourceDir : source
      const result = await importOneSource(sourcePath, destDir, new Set())

      expect(result).toEqual({
        sourcePath,
        status: 'failed',
        reason: "File changed during import: 'notes.txt'"
      })
      expect(await fs.readdir(destDir)).toEqual(['keep.txt'])
      expect(await fs.readFile(join(destDir, 'keep.txt'), 'utf8')).toBe('existing destination')
      expect(await fs.readFile(source, 'utf8')).toBe('new|new-tail')

      vi.restoreAllMocks()
      expect(await importOneSource(sourcePath, destDir, new Set())).toMatchObject({
        status: 'imported',
        renamed: false
      })
      const imported = join(destDir, ...(kind === 'folder' ? ['source'] : []), 'notes.txt')
      expect(await fs.readFile(imported, 'utf8')).toBe('new|new-tail')
    } finally {
      vi.restoreAllMocks()
      await fs.rm(root, { recursive: true, force: true })
    }
  }
)
