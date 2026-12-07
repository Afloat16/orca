## ELI5

Negative fractions and signed scientific-notation values should remain available to numeric parsing when an agent writes a spreadsheet. Orca was adding an apostrophe that forces these values to become text.

## What Changed

Before, `-.5`, `+1e3`, `-2.5E-4` and `-2.` were mistaken for formulas and sent as apostrophe-prefixed text. After, the numeric exception recognizes decimal numbers with optional fractional and exponent parts, allowing Sheets' USER_ENTERED parser to interpret them normally.

Formula-like strings such as `-SUM(A1:A2)`, `=1+1`, `@tag`, and the incomplete exponent `-1e` remain escaped when formulas have not been enabled. This repairs the shared cellsForInput path used by write, append and upsert.

## Why

The existing numeric exception recognizes only digits with an optional fractional tail. Google's USER_ENTERED contract permits numeric strings to be parsed as typed values. A complete decimal/exponent grammar prevents ordinary numeric inputs from being forced to text while retaining formula escaping.

## Linked Issue

Fixes #ISSUE_NUMBER

## Visual Proof

N/A. This is backend parsing, serialization or lifecycle behavior with no component or layout change. The before/after reproduction and focused regression document the observed behavior.

## Testing

- [x] I manually tested these changes locally
- [x] Automated tests added/updated, or explained why not below
- [x] Every added test fails without this change and avoids the test anti-patterns

The single production-codec regression passes under pinned Vitest 5.1.0. Restoring the original source makes the same fixed input/output fixture fail because four numeric values gain apostrophes. oxfmt and oxlint pass. No live Google account was used.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Performance

An anchored linear regex over the current cell replaces the narrower numeric check. No new API calls or background work.

## Risk

**Level:** Low. Valid signed numeric strings now use Sheets' normal value parsing. Callers that require literal text can continue to supply a leading apostrophe. Formula-like controls remain escaped. Reverting code does not rewrite values already stored in a sheet.

## AI Disclosure

Contribution owner: @Afloat16. GPT-6 Astra Pro assisted with implementation and regression analysis. Afloat16 owns the contribution's scope, review and submission.

## Review

Reviewed complete and incomplete exponents, leading and trailing decimal points, existing integer behavior and the preserved formula-like controls. The change stays in the existing Google integration boundary, adds no permissions or network destinations, and changes no platform paths, SSH/mobile protocols, agent runtime contracts or UI components. Only the Linux verification described above was executed.

## Agent skill upstream boundary

- [x] Not applicable, or this change copies or mechanically translates no upstream skill-installer source, tests, fixtures, registry entries, path tables, comments, or documentation.

## Notes

https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption

## Checklist

- [x] This PR is small and focused
- [x] I explained what changed and why, including before/after and mechanism
- [x] I stated the risk and revert behavior
- [x] Visual proof is N/A with a reason
- [x] Self-reviewed for correctness and performance
- [x] Cross-platform, SSH/remote and agent/integration impact considered
- [ ] Full pnpm lint, typecheck, test and build; CI coverage remains needed