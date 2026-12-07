## ELI5

A long attachment name should arrive intact without making the email invalid. Orca was putting the whole encoded filename on one physical header line, beyond the email format's line limit.

## What Changed

Before, an attachment named `文`.repeat(120) + `.txt` produced a 1,134-byte Content-Disposition line. After, the same name uses numbered RFC 2231 filename continuation parameters. The longest line in the fixture is 101 bytes, and an independent MIME parser recovers the complete filename and attachment data.

Keep existing short quoted/UTF-8 filename forms. Only parameters that would exceed the 998-byte physical-line limit use continuations. Percent-encoded octets stay intact, sections start at zero, and the charset appears only in the first section. The same limit covers an oversized ASCII name.

## Why

RFC 5322 section 2.1.1 limits physical lines to 998 characters. RFC 2231 sections 3 and 4.1 define parameter continuations for this situation. A filename of 120 CJK characters is within Windows/macOS filename-length limits while its percent-encoded form exceeds the email limit. Ordinary whitespace folding cannot split one filename parameter without changing its value.

## Linked Issue

Fixes #ISSUE_NUMBER

## Visual Proof

N/A. This is backend parsing, serialization or lifecycle behavior with no component or layout change. The before/after reproduction and focused regression document the observed behavior.

## Testing

- [x] I manually tested these changes locally
- [x] Automated tests added/updated, or explained why not below
- [x] Every added test fails without this change and avoids the test anti-patterns

Pinned Vitest 5.1.0 passed 3 files and 8 tests, covering the new codec regression and existing filename/header-folding behavior. Restoring the original production implementation makes the new test fail on the 998-byte limit. Python's standard-library email parser independently recovered the exact Unicode filename and `payload` bytes. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Performance

Short names retain their existing representation. Long names add a linear chunking pass over the encoded value. No additional network or disk work.

## Risk

**Level:** Low. The main risk is a recipient's handling of continued filename parameters. The syntax follows RFC 2231 and was independently parsed. Short-name fixtures remain unchanged. A plain revert restores the previous serializer.

## AI Disclosure

Contribution owner: @Afloat16. GPT-6 Astra Pro assisted with implementation and regression analysis. Afloat16 owns the contribution's scope, review and submission.

## Review

Reviewed continuation numbering, escaped-octet boundaries, first-section charset syntax, short filename compatibility, physical line limits, and decoded payload preservation. The change stays in the existing Google integration boundary, adds no permissions or network destinations, and changes no platform paths, SSH/mobile protocols, agent runtime contracts or UI components. Only the Linux verification described above was executed.

## Agent skill upstream boundary

- [x] Not applicable, or this change copies or mechanically translates no upstream skill-installer source, tests, fixtures, registry entries, path tables, comments, or documentation.

## Notes

https://www.rfc-editor.org/rfc/rfc2231
https://www.rfc-editor.org/rfc/rfc5322#section-2.1.1

## Checklist

- [x] This PR is small and focused
- [x] I explained what changed and why, including before/after and mechanism
- [x] I stated the risk and revert behavior
- [x] Visual proof is N/A with a reason
- [x] Self-reviewed for correctness and performance
- [x] Cross-platform, SSH/remote and agent/integration impact considered
- [ ] Full pnpm lint, typecheck, test and build; CI coverage remains needed