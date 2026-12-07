## What does this pull request do?

Loading a `Whitening` model currently assigns the caller's statistics directly to trainable parameter storage. Two separately constructed modules therefore share the supplied mean, and `lw`/`pca` also share eigenvectors. One ordinary SGD step on the first module changes the original statistics and the second module's descriptors, even though the second module is absent from the optimizer.

Copy the selected mean, eigenvectors and eigenvalues into owned storage before adapting the transform. Parameter objects are retained, so an optimizer created before `load_whitening_parameters` still updates the loaded module. Source dtype/device and the existing whitening formulas stay intact. Editing the caller's statistics afterward also leaves an already loaded module unchanged.

## Related issue or discussion

This fixes ownership in the existing statistics-loading path. All-state searches and the complete 44-commit `mkd.py` history did not identify an equivalent repair. #5834 corrected the `pcaws` shrinkage index for reduced output dimensions; its full patch retains the original storage assignments. #5836 and #6539 document descriptor conventions without specifying shared trainable storage.

## What did you check?

Python 3.12.16, PyTorch 2.5.1+cpu, one CPU thread, against main `a41344411c4039d9dd621aff70365b16183ca868`:

- New float32/float64 regressions on main: 24 failed. The fixed regressions across float32, float64, float16 and bfloat16: 48 passed.
- All four transform variants exercise real forward/backward/SGD calls. Constructor and explicit-reload cases preserve the source statistics and a separate module's output while the trained module changes. Reloading uses an optimizer created before loading. Additional cases edit all three source tensors and verify loaded parameters and descriptors stay unchanged.
- Complete MKD test file with its existing synthetic-weight fixture: 209 passed, 8 skipped. For this offline run, a local fixture additionally suppressed the download wrapper's prefetch before the existing weight mock; no whitening operation was mocked. ONNX Runtime telemetry was disabled and a Python network audit guard recorded zero connection/send attempts. The initial direct test run was interrupted by a blocked telemetry request and is not counted as a completed run.
- All 12 all-file pre-commit hooks, `ty==0.0.9 check kornia` and `git diff --check` pass. No local CUDA, MPS, full Inductor or ONNX conformance claim.

An independent shared-statistics probe measured a maximum change of `0.199429` in the untouched second module's descriptors on main. This branch and the existing external-`deepcopy` workaround both give exactly zero change, with no source-statistics mutation.

Whole constructor-plus-forward timings use 512 float32 descriptors, 238 input dimensions and 128 output dimensions, gradients enabled and autocast disabled. Five interleaved groups of 25 warmed calls gave:

| Transform | Main | This branch | Main with external statistics copy |
| --- | ---: | ---: | ---: |
| `lw` | 0.596 ms | 0.609 ms | 0.755 ms |
| `pcawt` | 0.646 ms | 0.669 ms | 0.785 ms |

Forward outputs before training are bitwise identical across the three paths. The fix copies 123,320 bytes of selected float32 statistics at this shape, leaving unused eigenvector columns uncopied. This is an ownership-correctness fix; no speedup is claimed.

## Which part was done by a human, if any?

Primary contribution owner: @Afloat16. Afloat16 defined the practical-impact and novelty criteria, directed the contribution, and confirmed reviewing the submitted changes. Afloat16 is responsible for the submission and maintainer follow-up.

ChatGPT (GPT-6 Astra Pro) investigated whitening-parameter aliasing across dictionary-based construction, designed and implemented the proposed change and regression tests, and ran the automated checks reported above. A separate ChatGPT agent reviewed the proposed patch and its reported validation evidence.

Posted on behalf of @Afloat16 by ChatGPT (GPT-6 Astra Pro).


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->

<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **Bug Fixes**
  * Loaded whitening parameters are now independent of the source model’s statistics and other instances loaded from that model.
  * Training or updating source statistics no longer unintentionally changes another whitening instance’s parameters or outputs.
  * Reloading statistics continues to preserve optimizer-registered parameters, gradients, device, and data type.

<!-- end of auto-generated comment: release notes by coderabbit.ai -->