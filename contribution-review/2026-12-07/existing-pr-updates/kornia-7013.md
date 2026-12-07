## What does this pull request do?

Fix `ImageRegistrator.register` failing during its second optimizer step when source or destination images have autograd history. Ordinary outputs from another model reproduce the error even with a single pyramid level; leaf images requiring gradients also fail with a multilevel pyramid. With a single-level leaf input, registration completes but unexpectedly accumulates gradients in the images.

The optimizer only owns transform-model parameters, but unrestricted `loss.backward()` also traverses the input-image and reusable pyramid graphs. Restrict backward to the model's trainable parameters. Registration keeps the same optimization result while preserving independently produced images' existing gradients and their graphs for the caller's later loss. Frozen and unused custom-model parameters retain their existing behavior. This does not introduce differentiation through optimizer updates.

## Related issue or discussion

No linked issue. This is a focused correction to the existing public registration workflow. All-state registration/backward/gradient/graph searches, the author's history and the complete 38-commit `image_registrator.py` history found no equivalent fix. #6568 promotes half-precision optimization and restores parameter dtypes, #5074 resets the convergence comparison between pyramid levels, and #6432 documents the model-only optimization contract; they retain the unrestricted backward call.

## What did you check?

- On exact main `a41344411c4039d9dd621aff70365b16183ca868`, all **32 new cases fail**: 24 revisit a freed graph and eight accumulate unintended image gradients. After the fix, **all 32 pass**. They cover translation and homography, one/two pyramid levels, leaf images and sigmoid producer outputs, and float16/bfloat16/float32/float64.
- Every case calls the full public `register` method, compares the fitted nonidentity matrix against an independently constructed registrator with detached inputs, checks prepopulated source/destination gradients remain unchanged, and successfully backpropagates the caller's subsequent image loss against an independent PyTorch gradient reference. The CPU fitted matrices are bitwise identical.
- Complete `tests/geometry/transform/test_image_registrator.py`, all four dtypes with slow tests: **188 passed, 14 skipped, 18 deselected**. Two existing CPU half/bfloat16 real-image tests fail when their assertion code calls `torch.inverse` on the low-precision ground-truth matrix. The same two failures reproduce on the unchanged main worktree; float32/float64 real-image registration passes.
- A separate full-register custom-model control in all four dtypes confirms an active parameter receives finite nonzero gradients, a frozen parameter and an unused trainable parameter remain unchanged with no gradients, the fitted matrix matches the detached-input control exactly, and the upstream producer graph remains usable.
- All 12 all-file pre-commit hooks, full `ty check kornia` and `git diff --check` pass.

Whole public-call cost on CPU, PyTorch 2.5.1, float32, one thread, a 1 x 1 x 64 x 96 image pair, three pyramid levels and ten iterations per level, five interleaved groups of three warmed calls:

| Transform / inputs | Main median | Fixed median |
| --- | ---: | ---: |
| Translation / ordinary images | 95.415 ms | 99.801 ms |
| Homography / ordinary images | 96.969 ms | 101.492 ms |
| Translation / independent producer graph | 95.443 ms | 95.761 ms |
| Homography / independent producer graph | 84.362 ms | 86.223 ms |

For the graph-connected rows, main uses the existing explicit caller-side detach workaround; the fix accepts the original images. Those rows also include the caller's subsequent image backward. All four comparisons have bitwise-identical fitted matrices. There is timing noise and no speedup claim: this change corrects gradient ownership and avoids graph-reuse crashes. CUDA and MPS were not run locally.

## Follow-up: frozen models at `74b62de`

Current source head: `74b62de392a679da125369215cc70415978a260a`.

The optimization loop now skips backward and optimizer updates when every transform-model parameter is frozen, preserving final and intermediate transform returns. Restricted backward remains in place for trainable models. The added public `register()` regression covers frozen translation and homography, existing input gradients, intermediate models, and a later backward through the inputs.

[Validation of this exact source SHA/tree](https://github.com/Afloat16/kornia/actions/runs/47081508491) passed on CPU float32/float64 with PyTorch 2.5.1 and 2.15.0. In each environment, all four added cases fail with the empty-backward-input error when only the implementation is replaced with `8ac55b3`; restoring the current implementation passes the registration module with **100 passed, 4 skipped, 18 deselected**. The skips are the existing slow cases; the deselections are half-only cases outside the selected dtypes. All 12 repository pre-commit hooks and `ty check kornia` passed on PyTorch 2.15.0. Source identity and final clean-worktree checks passed.

An additional independent ChatGPT review and local validation of the same `74b62de` head checked the frozen-model guard without changing the branch. The public graph-ownership and frozen-model cases passed on CPU float32, float64, float16 and bfloat16 (**40 passed**). The complete registration test file, including slow toy and real-image cases, passed on CPU float32/float64 (**104 passed, 18 deselected**) with PyTorch 2.5.1. Existing cached test data were reused. CUDA/MPS and compile were not run in this additional local check.

For this follow-up, CodeRabbit supplied the report. ChatGPT (GPT-6 Astra Pro) implemented the fix and regression test, reviewed the diff, and ran the validation above.

## Which part was done by a human, if any?

Primary contribution owner: @Afloat16. Afloat16 defined the practical-impact and novelty criteria, directed the contribution, and confirmed reviewing the submitted changes. Afloat16 is responsible for the submission and maintainer follow-up.

ChatGPT (GPT-6 Astra Pro) investigated input autograd-graph handling during image registration, designed and implemented the proposed change and regression tests, and ran the automated checks reported above. A separate ChatGPT agent reviewed the proposed patch and its reported validation evidence.

Posted on behalf of @Afloat16 by ChatGPT (GPT-6 Astra Pro).


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->
<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **Bug Fixes**
  * Image registration now works with images that have existing gradients or are connected to a computation graph. Registration no longer changes gradients already accumulated for those images, and callers can still calculate gradients through the images afterward. This applies to translation and homography transforms, with single- and multi-level image pyramids. Registration also handles frozen transform parameters without producing invalid transforms.
<!-- end of auto-generated comment: release notes by coderabbit.ai -->