import { expect, it } from 'vitest'
import { decodeGitDiffUtf16Text, decodeLegacyGitDiffText } from './git-diff-text-encoding'

it('keeps an authored replacement character in BOM-marked UTF-16 without accepting invalid text', async () => {
  const text = '// literal \uFFFD stays\n'
  const littleEndian = Buffer.from(`\ufeff${text}`, 'utf16le')
  for (const bytes of [littleEndian, Buffer.from(littleEndian).swap16()]) {
    await expect(decodeGitDiffUtf16Text(bytes, undefined, true)).resolves.toBe(text)
  }
  // A lone high surrogate remains invalid in either byte order.
  for (const hex of ['fffe00d8', 'feffd800']) {
    await expect(
      decodeGitDiffUtf16Text(Buffer.from(hex, 'hex'), undefined, true)
    ).resolves.toBeUndefined()
  }
  await expect(
    decodeGitDiffUtf16Text(Buffer.from('\ufefftext\0', 'utf16le'), undefined, true)
  ).resolves.toBeUndefined()
})

it('preserves a GB18030 replacement character in direct and streamed diffs, but rejects incomplete bytes', async () => {
  const options = { fileEncoding: 'gb18030', guessFileEncoding: false } as const
  // GB18030 encodes the literal U+FFFD as these four bytes.
  const replacement = Buffer.from('8431a437', 'hex')
  for (const prefix of ['// literal ', 'A'.repeat(256 * 1024 - 1)]) {
    const bytes = Buffer.concat([Buffer.from(prefix), replacement, Buffer.from(' stays\n')])
    await expect(decodeLegacyGitDiffText(bytes, options)).resolves.toBe(`${prefix}\uFFFD stays\n`)
  }
  await expect(
    decodeLegacyGitDiffText(Buffer.from('8431a4', 'hex'), options)
  ).resolves.toBeUndefined()
})
