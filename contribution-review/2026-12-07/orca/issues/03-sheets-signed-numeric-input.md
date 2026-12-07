## Problem

Negative fractions and signed scientific-notation values should remain available to numeric parsing when an agent writes a spreadsheet. Orca was adding an apostrophe that forces these values to become text.

## Reproduction

Observed against stablyai/orca commit 3811ac532ccf5cdd93ce527b9b19c6a3b629de3f.

Call cellsForInput([['-.5', '+1e3', '-2.5E-4', '-2.', '-3', '-SUM(A1:A2)', '=1+1', '@tag', '-1e']], false) in src/main/google/google-sheets.ts and inspect the serialized values.

## Actual result

cellsForInput prepends apostrophes to valid signed numeric strings including -.5, +1e3, -2.5E-4 and -2.

## Expected result

Those numeric strings remain unchanged; -SUM(A1:A2), =1+1, @tag and -1e still receive a leading apostrophe.

## Production path

src/main/google/google-sheets.ts

## Verification

The single production-codec regression passes under pinned Vitest 5.1.0. Restoring the original source makes the same fixed input/output fixture fail because four numeric values gain apostrophes. oxfmt and oxlint pass. No live Google account was used.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Proposed fix

Before, `-.5`, `+1e3`, `-2.5E-4` and `-2.` were mistaken for formulas and sent as apostrophe-prefixed text. After, the numeric exception recognizes decimal numbers with optional fractional and exponent parts, allowing Sheets' USER_ENTERED parser to interpret them normally.

Formula-like strings such as `-SUM(A1:A2)`, `=1+1`, `@tag`, and the incomplete exponent `-1e` remain escaped when formulas have not been enabled. This repairs the shared cellsForInput path used by write, append and upsert.

## Related work checked

- #46566: Match upsert keys before formula escaping; does not change numeric grammar.
- #13532: Excel workbook editor; unrelated to Google Sheets input.

## Environment

Linux; Node 24.22.3; deterministic local fixtures. No live Google account was modified.