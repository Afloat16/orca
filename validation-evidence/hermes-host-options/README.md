# Hermes host-options render evidence

These are actual 960×540 screenshots of the unchanged production NativeChatQueuedMessageCard, Button, Tooltip and stylesheet, rendered with synthetic props on an isolated Xvfb display in repository-pinned Electron 45.6.1.

The props use recorded, verified host responses: baseline 257cc7b8ee1b6494eb08aa49e042cc5fd62290a7 returns inject at rest; fixed source 95755a5d3bf03019f94d46dd021d7bb7b2841c61 (tree a721e4b28f408b323c3dd37c092f3541d2f83f36) returns queue. The card itself is unchanged between these two renders. Inactive store and ancillary ports are isolated; unexpected ancillary branches throw.

- Host and ACP validation: https://github.com/Afloat16/orca/actions/runs/49213675384
- Actual component capture: https://github.com/Afloat16/orca/actions/runs/49215834131
- Before: before.png
- After: after.png
- Complete provenance, source hashes, image hashes and capture assertions: capture.json

This is an isolated production component capture, not a full application or live Hermes session. The earlier renderer window before its first current host-options response is outside this fix. It remains described in the PR rather than claimed resolved.

