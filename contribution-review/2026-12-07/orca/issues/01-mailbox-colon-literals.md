## Problem

A colon inside a real email address should stay part of that address. Orca was treating it as the separator after an address-group name and losing the beginning of the mailbox.

## Reproduction

Observed against stablyai/orca commit 3811ac532ccf5cdd93ce527b9b19c6a3b629de3f.

Call the exported mailboxAddresses function in src/shared/google/email-address-list.ts with `Team: "east:ops"@example.test, ops@[IPv6:2001:db8::1];`. The shared Gmail trigger matcher uses this parser for recipient identities.

## Actual result

mailboxAddresses('Team: "east:ops"@example.test, ops@[IPv6:2001:db8::1];') => ['ops"@example.test']

## Expected result

The same production call returns ['"east:ops"@example.test', 'ops@[ipv6:2001:db8::1]'].

## Production path

src/shared/google/email-address-list.ts

## Verification

Pinned Vitest 5.1.0 with an isolated Node configuration passed the directly imported production-parser regression (1 file, 1 test). Restoring the original production file makes the same test fail with the truncated mailbox. The original and modified production TS were also executed through Node's stripTypeScriptTypes for before/after output. Pinned oxfmt 0.79.0 and oxlint 1.94.0 pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Proposed fix

Before, parsing `Team: "east:ops"@example.test, ops@[IPv6:2001:db8::1];` returned only `ops"@example.test`. After, it returns both complete mailboxes: `"east:ops"@example.test` and `ops@[ipv6:2001:db8::1]`.

Replace the unconditional last-colon slice with a linear scan that recognizes prefixes only outside quoted local parts and domain literals, including escaped characters. Existing group and obsolete-route prefixes still get removed. Gmail sender/recipient comparisons and trigger matching use this shared parser.

## Related work checked

- #55641: Address-comment parsing/compose, not colons inside a mailbox.
- #55746: Address-comment integration follow-up.
- #44831: Display-name address isolation; quoted-local-part and IPv6 colons are a different parser boundary.

## Environment

Linux; Node 24.22.3; deterministic local fixtures. No live Google account was modified.