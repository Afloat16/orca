## ELI5

A colon inside a real email address should stay part of that address. Orca was treating it as the separator after an address-group name and losing the beginning of the mailbox.

## What Changed

Before, parsing `Team: "east:ops"@example.test, ops@[IPv6:2001:db8::1];` returned only `ops"@example.test`. After, it returns both complete mailboxes: `"east:ops"@example.test` and `ops@[ipv6:2001:db8::1]`.

Replace the unconditional last-colon slice with a linear scan that recognizes prefixes only outside quoted local parts and domain literals, including escaped characters. Existing group and obsolete-route prefixes still get removed. Gmail sender/recipient comparisons and trigger matching use this shared parser.

## Why

A valid quoted mailbox or IPv6 domain literal can contain colons. The previous operation confused address syntax with group/route syntax. Keeping that distinction in the shared parser repairs its callers together.

## Linked Issue

Fixes #ISSUE_NUMBER

## Visual Proof

N/A. This is backend parsing, serialization or lifecycle behavior with no component or layout change. The before/after reproduction and focused regression document the observed behavior.

## Testing

- [x] I manually tested these changes locally
- [x] Automated tests added/updated, or explained why not below
- [x] Every added test fails without this change and avoids the test anti-patterns

Pinned Vitest 5.1.0 with an isolated Node configuration passed the directly imported production-parser regression (1 file, 1 test). Restoring the original production file makes the same test fail with the truncated mailbox. The original and modified production TS were also executed through Node's stripTypeScriptTypes for before/after output. Pinned oxfmt 0.79.0 and oxlint 1.94.0 pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Performance

One linear scan per mailbox replaces the last-colon search. There is no new I/O, timer, request or retained cache.

## Risk

**Level:** Low. Prefix interpretation changes for quoted and bracketed address content. This does not broaden the separate outgoing address validator. A plain revert restores the old parser.

## AI Disclosure

Contribution owner: @Afloat16. GPT-6 Astra Pro assisted with implementation and regression analysis. Afloat16 owns the contribution's scope, review and submission.

## Review

Reviewed quote/escape state, IPv6 literals, group and route prefixes, live parser callers, and failure of the regression against the original implementation. The change stays in the existing Google integration boundary, adds no permissions or network destinations, and changes no platform paths, SSH/mobile protocols, agent runtime contracts or UI components. Only the Linux verification described above was executed.

## Agent skill upstream boundary

- [x] Not applicable, or this change copies or mechanically translates no upstream skill-installer source, tests, fixtures, registry entries, path tables, comments, or documentation.

## Notes

No saved-data migration or platform-specific paths.

## Checklist

- [x] This PR is small and focused
- [x] I explained what changed and why, including before/after and mechanism
- [x] I stated the risk and revert behavior
- [x] Visual proof is N/A with a reason
- [x] Self-reviewed for correctness and performance
- [x] Cross-platform, SSH/remote and agent/integration impact considered
- [ ] Full pnpm lint, typecheck, test and build; CI coverage remains needed