# Export Pro final acceptance criteria

Local P7.9–P7.10 gate against 4cf6c658. These are engineering thresholds for this pass. Production approval remains separate.

| Check | Required evidence and pass condition |
| --- | --- |
| Fidelity | Export all 78 display models at original precision, all visible layers, one unchanged P6 finish per model spanning all ten. Every GLB downloads and matches the baseline SHA-256, including embedded textures. No changes to Lab profiles or source permissions. |
| Speed | Pair runs on the same computer and Chrome using download click to download start, excluding initial loading and disk writes. Three paired runs for 003, 004, 010, 013, 024, 033, 034, 042, 044, 051, 066 and 068. One pair for the remainder. Compare medians. Require lower time for both 066 and 068, lower aggregate time for the other eight, and no individual slowdown exceeding both 10% and 100 ms. Flag even smaller changes in the review. |
| Memory | Keep 8K readback at or below 1,026 RGBA rows and GLB snapshots at or below 32 MiB. No model may exceed its paired baseline renderer RSS peak by both 10% and 64 MiB. Use the same sampling rate within pairs. Include loaded scene, exclude GPU. |
| Cancellation | On 066 and 068, cancel during surface processing. Require acknowledgement within 1 second, zero unwanted downloads, no remaining export worker and successful retry with identical output. |
| CMS | Exercise the shared path with an unseen ID via simulated CMS catalogue and storage responses. Require identical output for equivalent input without per-ID code or changes to production. |
| Engineering | Application and tooling TypeScript, changed source lint, relevant unit tests, production build and diff check pass. Verify the standalone demo and report. Remove disposable test data. |

For release, rerun any failed gates and confirm a real CMS upload, publication, export and removal on an authorized staging system. P3.3 and target hardware checks remain for pre-production. Sampled RSS is not total system memory. Report single-run outliers as observations, not conclusive performance changes.

A single-run overrun triggers two additional pairs, with both versions in alternating order. Retain the first run, show all three and use their medians under the original thresholds.

## P7.9–P7.10 local result

All eight local checks passed. This result does not authorize release. Test the real CMS lifecycle, customer hardware and P3.3 separately.

| Check | Evidence |
| --- | --- |
| Fidelity | 78/78 GLBs matched the P7.6 SHA-256 values with the original display geometry and approved P6 materials. One finish per artwork, all ten represented. |
| Large model speed | Median download start fell from 10,515 to 7,769 ms for 066 and from 4,705 to 4,463 ms for 068. |
| Other eight | The eight original focus medians excluding 024, 033, 066 and 068 totalled 4,060 ms before and 3,122 ms after. |
| Per-model speed | 71 faster. 004, 005, 018, 034, 061, 062 and 071 were slower within tolerance. |
| Memory | 67 lower, 11 higher within tolerance. Median renderer RSS on 066 rose from 1,861 to 1,876 MiB. On 068 it fell from 1,241 to 1,207 MiB. |
| Cancel | At 25% plus 70 ms, Esc acknowledged in 785 ms on 066 and 124 ms on 068. No downloads or workers remained. Retries matched. |
| CMS | Simulated catalogue and storage responses for unseen IDs 901 and 902 produced the same hashes as 024 and 033. No live uploads. |
| Engineering | 135 tests passed, both TypeScript projects clean, targeted lint, Vite build and diff checks passed. Chrome demo exports for 024, 033 and 068 matched. |

106 paired comparisons cover 14 models with three runs (including repeat cases 067 and 069) and 64 with one run. After separating UV coordinates and integer tile widths, 066 and 068 were remeasured for three pairs using that final path. Sampling interval was 280 ms on 066 and 068 and 110 ms elsewhere. GPU and disk writes are outside this comparison.

## Direct P7.8 comparison

Six extra pairs against 9b66e6c3 isolate the two previous exceptions. Each row lists the three observations followed by the median.

| Metric | P7.8 | P7.10 |
| --- | --- | --- |
| 024 download start (ms) | 4834, 4529, 4468 → 4529 | 3166, 2983, 2849 → 2983 |
| 033 renderer RSS (MiB) | 517, 514, 517 → 517 | 483, 499, 495 → 495 |
