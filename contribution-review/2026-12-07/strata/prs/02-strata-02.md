## Problem and result

Valid object-root response schemas using a percent-escaped definition name or a pointer into a subschema array were rejected with HTTP 400 before loading the model. These references now resolve and the response is still checked against its actual schema.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Decode the URI fragment, unescape JSON Pointer tokens, and walk object keys or canonical array indices. Reject anchors and invalid indices before model loading.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: 12c9c44b85575eb9d2e1b2e8b8fe5f6608a39706, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: The percent-escaped and array-index reference HTTP cases failed with HTTP 400 on the base; the existing slash/tilde reference remained accepted.

**Passed:**

- `python -m pytest terminal/serve/test_structured.py::Structured::test_root_local_refs_resolve_uri_escaped_names_and_array_entries -q --disable-warnings` — 1 passed; 3 subtests passed on the final code
- `git diff --check` — clean.

Earlier validation (not the final revision): Before the final array-index length guard, the full structured suite passed: 19 tests and 57 subtests. The full suite was not rerun after that guard; the focused HTTP test was rerun.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

Local fragment JSON Pointers only. Named anchors remain unsupported. Validation used optional jsonschema 4.26 with MockEngine.
