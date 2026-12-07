## What does this pull request do?

`ZCAWhitening.load_state_dict` can report that all keys matched when a fitted checkpoint is missing one of its three fit tensors. Loading that state into an unfitted module then fails on a later forward or inverse call. A plain dictionary without version metadata can also silently combine a partial saved fit with an already fitted destination's previous tensors.

Treat the presence of any saved fit tensor as a fitted checkpoint and report every missing fit key through PyTorch's normal loading diagnostics. Keep the compatibility fallback for genuinely empty legacy checkpoints. This changes missing-key reporting, without adding a public API or changing whitening calculations.

The regression covers each missing tensor, fitted and unfitted destinations, direct and nested modules, retained and stripped metadata, and both strict and non-strict loading.

## Related issue or discussion

No related open issue found. This is a follow-up to the existing fitted-state serialization introduced in #5338; that PR did not cover incomplete fitted checkpoints. Searches of prior PRs and issues for ZCA state dictionaries, checkpoints, and missing keys found no existing fix for this case.

## What did you check?

On current main `a41344411c4039d9dd621aff70365b16183ca868`, the new regression produced **36 failures and 12 passes** before the implementation change: strict loading did not raise for the affected cases.

After the fix, the full ZCA module test file reports **172 passed, 1 skipped, 4 deselected**. This includes existing valid fitted-state round trips, inverse transforms, unfitted-state loading, and legacy checkpoint compatibility.

Environment: Python 3.12.16, PyTorch 2.5.1+cpu, CPU float32 and float64. The repository's commands were run directly in the local environment because Pixi is unavailable. AOT eager was selected for the existing compile tests; CUDA, MPS and the full repository test suite were not run.

```text
OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 KORNIA_TEST_OPTIMIZER=aot_eager \
  .venv/bin/python -m pytest tests/enhance/test_zca.py --device=cpu --dtype=float32,float64 -q --tb=short
# 172 passed, 1 skipped, 4 deselected

.venv/bin/python -m pre_commit run --all-files
# All 12 hooks passed

uvx --from ty==0.0.9 ty check kornia
# All checks passed!

git diff --check
# Passed
```

## Which part was done by a human, if any?

Primary contribution owner: @Afloat16. Afloat16 defined the practical-impact and novelty criteria, directed the contribution, and confirmed reviewing the submitted changes. Afloat16 is responsible for the submission and maintainer follow-up.

ChatGPT (GPT-6 Astra Pro) investigated the handling of incomplete fitted ZCA checkpoints, designed and implemented the proposed change and regression tests, and ran the automated checks reported above. A separate ChatGPT agent reviewed the proposed patch and its reported validation evidence.

Posted on behalf of @Afloat16 by ChatGPT (GPT-6 Astra Pro).


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->
<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **Bug Fixes**
  * Improved loading of ZCA whitening checkpoints. Older checkpoints without fitted data now preserve an existing fit, even when version metadata is absent.
  * Incomplete checkpoints containing some fitted data now clearly report which fitted values are missing. Strict loading raises an error, while non-strict loading reports the missing values.
<!-- end of auto-generated comment: release notes by coderabbit.ai -->