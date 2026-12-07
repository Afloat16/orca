## Problem

Markdown uses padding spaces to show literal backticks inside inline code. Those padding spaces should not become part of text appended to a Google Doc.

## Reproduction

Observed against stablyai/orca commit 3811ac532ccf5cdd93ce527b9b19c6a3b629de3f.

Pass `Use `` `name` `` then **next**.` to markdownToDocText. Inspect both the inserted text and the resulting code/bold start/end offsets. The all-space and multiple-space fixture is `  x  ` followed by an all-space code span.

## Actual result

markdownToDocText('Use `` `name` `` then **next**.') has text length 23; the code span ends at 12 and bold begins at 18.

## Expected result

Text is 'Use `name` then next.' (length 21), code span [4,10), bold span [16,20).

## Production path

src/main/google/google-docs-markdown.ts

## Verification

Pinned Vitest 5.1.0 passed 5 directly imported production-parser test files and 15 tests. The new regression failed against the original production code, showing the two extra spaces and shifted offsets. Existing escapes, link parentheses, thematic breaks and underscore handling remain covered. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Proposed fix

Before, Markdown containing a double-backtick code span around `name`, padded with one space on each side, inserted those extra spaces into the document. After, the output is `Use `name` then next.` and the later bold range is computed from the normalized text.

For a recognized inline code span, remove exactly one ASCII space from each end only when both ends have spaces and the contents are not entirely spaces. All-space spans and extra intentional spaces stay intact. Backslashes still remain literal inside code.

## Related work checked

- #49730: Nested fenced-code blocks, not inline span padding.
- #49753: Shared GFM table-cell code-span boundaries, in another module.
- #55479: Backslash-escape decoding.
- #55521: Merged escape scanner; padding remained unnormalized.

## Environment

Linux; Node 24.22.3; deterministic local fixtures. No live Google account was modified.