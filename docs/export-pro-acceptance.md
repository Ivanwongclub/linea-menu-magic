# Export Pro final acceptance criteria

Local P7.7–P7.8 gate against 4cf6c658. These are engineering thresholds for this pass. Production approval remains separate.

| Check | Required evidence and pass condition |
| --- | --- |
| Fidelity | Export all 78 display models at original precision, all visible layers, one unchanged P6 finish per model spanning all ten. Every GLB downloads and matches the baseline SHA-256, including embedded textures. No changes to Lab profiles or source permissions. |
| Speed | Pair runs on the same computer and Chrome using download click to download start, excluding initial loading and disk writes. Three paired runs for 003, 004, 010, 013, 034, 042, 044, 051, 066 and 068. One pair for the remainder. Compare medians. Require lower time for both 066 and 068, lower aggregate time for the other eight, and no individual slowdown exceeding both 10% and 100 ms. Flag even smaller changes in the review. |
| Memory | Keep 8K readback at or below 1,026 RGBA rows and GLB snapshots at or below 32 MiB. No model may exceed its paired baseline renderer RSS peak by both 10% and 64 MiB. Use the same sampling rate within pairs. Include loaded scene, exclude GPU. |
| Cancellation | On 066 and 068, cancel during surface processing. Require acknowledgement within 1 second, zero unwanted downloads, no remaining export worker and successful retry with identical output. |
| CMS | Exercise the shared path with an unseen ID via simulated CMS catalogue and storage responses. Require identical output for equivalent input without per-ID code or changes to production. |
| Engineering | Application and tooling TypeScript, changed source lint, relevant unit tests, production build and diff check pass. Verify the standalone demo and report. Remove disposable test data. |

For release, rerun any failed gates and confirm a real CMS upload, publication, export and removal on an authorized staging system. P3.3 and target hardware checks remain for pre-production. Sampled RSS is not total system memory. Report single-run outliers as observations, not conclusive performance changes.

A single-run overrun triggers two additional pairs, with both versions in alternating order. Retain the first run, show all three and use their medians under the original thresholds.

## Local result

28 models had three pairs, 50 had one. All 134 comparisons used the same P6 finish within each pair. All ten previously slower models improved. Median download start on 066 went from 13,319 to 9,687 ms, and on 068 from 8,289 to 6,643 ms. Renderer RSS went from 1,830 to 1,948 MiB and from 1,008 to 985 MiB respectively. Esc acknowledgement took 671 and 295 ms. The eight other focus medians totalled 3,815 ms before and 3,434 ms after.

Two gates remain open. Keep the first run and both additional pairs as evidence.

| Model | Gate | P7.6 → P7.8 by round | Median change |
| --- | --- | --- | --- |
| 024 | Time, ms | 5320 → 6854, 6327 → 7223, 5367 → 5645 | +1487 ms, +27.7% |
| 033 | Renderer RSS, MiB | 422 → 513, 494 → 397, 416 → 500 | +78 MiB, +18.5% |

Hold release until both exceptions are resolved. Diagnose 024 with separate GPU, encoding and packing timings. Profile 033 allocation lifetimes during the last encode. Repeat the three pairs and cancellation checks after changes. The interactive local report contains all per-model values and hashes. Simulated CMS IDs 901 and 902 matched the equivalent display inputs for 004 and 008.
