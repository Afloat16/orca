## Problem

A long attachment name should arrive intact without making the email invalid. Orca was putting the whole encoded filename on one physical header line, beyond the email format's line limit.

## Reproduction

Observed against stablyai/orca commit 3811ac532ccf5cdd93ce527b9b19c6a3b629de3f.

Build a draft with one attachment whose name is '文'.repeat(120)+'.txt' and data is Buffer.from('payload'). Split the returned message at CRLF and measure each line with Buffer.byteLength. Decode the attachment with an independent RFC 2231-capable MIME parser.

## Actual result

buildMimeMessage with attachment name '文'.repeat(120)+'.txt' produces a 1,134-byte physical line.

## Expected result

Longest physical line is 101 bytes; Python email.parser recovers the exact Unicode filename and payload bytes.

## Production path

src/main/google/gmail-mime-message.ts

## Verification

Pinned Vitest 5.1.0 passed 3 files and 8 tests, covering the new codec regression and existing filename/header-folding behavior. Restoring the original production implementation makes the new test fail on the 998-byte limit. Python's standard-library email parser independently recovered the exact Unicode filename and `payload` bytes. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Proposed fix

Before, an attachment named `文`.repeat(120) + `.txt` produced a 1,134-byte Content-Disposition line. After, the same name uses numbered RFC 2231 filename continuation parameters. The longest line in the fixture is 101 bytes, and an independent MIME parser recovers the complete filename and attachment data.

Keep existing short quoted/UTF-8 filename forms. Only parameters that would exceed the 998-byte physical-line limit use continuations. Percent-encoded octets stay intact, sections start at zero, and the charset appears only in the first section. The same limit covers an oversized ASCII name.

## Related work checked

- #56103: Folds top-level To/References wide tokens; attachment filename parameters are not passed through that folder.
- #55427: Escapes MIME-reserved punctuation in Unicode filename parameters.
- #55444: Integration of the filename-punctuation fix.
- #55510: Top-level message header folding.
- #55531: Top-level header folding follow-up.

## Environment

Linux; Node 24.22.3; deterministic local fixtures. No live Google account was modified.