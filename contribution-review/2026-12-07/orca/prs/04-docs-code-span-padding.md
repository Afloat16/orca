## ELI5

Markdown uses padding spaces to show literal backticks inside inline code. Those padding spaces should not become part of text appended to a Google Doc.

## What Changed

Before, Markdown containing a double-backtick code span around `name`, padded with one space on each side, inserted those extra spaces into the document. After, the output is `Use `name` then next.` and the later bold range is computed from the normalized text.

For a recognized inline code span, remove exactly one ASCII space from each end only when both ends have spaces and the contents are not entirely spaces. All-space spans and extra intentional spaces stay intact. Backslashes still remain literal inside code.

## Why

This is the normalization rule in CommonMark section 6.1. It represents code that starts or ends in a backtick without inserting artificial padding. Normalizing before appending to the output preserves subsequent Google Docs style positions.

## Linked Issue

Fixes #ISSUE_NUMBER

## Visual Proof

N/A. This is backend parsing, serialization or lifecycle behavior with no component or layout change. The before/after reproduction and focused regression document the observed behavior.

## Testing

- [x] I manually tested these changes locally
- [x] Automated tests added/updated, or explained why not below
- [x] Every added test fails without this change and avoids the test anti-patterns

Pinned Vitest 5.1.0 passed 5 directly imported production-parser test files and 15 tests. The new regression failed against the original production code, showing the two extra spaces and shifted offsets. Existing escapes, link parentheses, thematic breaks and underscore handling remain covered. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Performance

At most one scan of recognized code-span content distinguishes all-space values. The step remains linear and adds no I/O, request or persistent state.

## Risk

**Level:** Low. Only recognized inline-code padding changes. Exact fixtures cover literal backticks, all-space spans, additional spaces and later bold positions. Reverting code does not rewrite text already appended to a Google Doc.

## AI Disclosure

Contribution owner: @Afloat16. GPT-6 Astra Pro assisted with implementation and regression analysis. Afloat16 owns the contribution's scope, review and submission.

## Review

Reviewed the CommonMark ASCII-space rule, inserted content, exact code and bold offsets, preserved escape behavior and independent fenced-code handling. The change stays in the existing Google integration boundary, adds no permissions or network destinations, and changes no platform paths, SSH/mobile protocols, agent runtime contracts or UI components. Only the Linux verification described above was executed.

## Agent skill upstream boundary

- [x] Not applicable, or this change copies or mechanically translates no upstream skill-installer source, tests, fixtures, registry entries, path tables, comments, or documentation.

## Notes

https://spec.commonmark.org/0.31.2/#code-spans

## Checklist

- [x] This PR is small and focused
- [x] I explained what changed and why, including before/after and mechanism
- [x] I stated the risk and revert behavior
- [x] Visual proof is N/A with a reason
- [x] Self-reviewed for correctness and performance
- [x] Cross-platform, SSH/remote and agent/integration impact considered
- [ ] Full pnpm lint, typecheck, test and build; CI coverage remains needed