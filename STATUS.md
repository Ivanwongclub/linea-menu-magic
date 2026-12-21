# Export Pro · P7.4–P7.6

- Local dev only. P6 Lab recipes and mesh precision remain fixed. P3.3 is deferred to the pre-production review.
- Implemented bounded 8K readback, row-major edge padding and cancellable GPU fence polling for shared artwork exports, including CMS uploads.
- Checked against e4d6cafe in local Chrome. All 78 paired GLBs matched SHA-256 (one finish per artwork, all ten represented). Renderer RSS samples fell on 78/78. Download start was faster on 67, tied on one and slower on ten. The synthetic CMS response for a new ID reused #004 geometry and produced the same GLB. Live upload was outside this local pass.
- Three-run medians for #067 and #068 respectively: 12.193 → 8.246 s and 10.855 → 12.424 s. Peak RSS 1719 → 1249 and 1775 → 931 MiB. One Esc trial each at 25% took 851 → 560 and 1329 → 266 ms. No downloads or workers remained after cancellation. Offline retry passed.
- Next: investigate variability on #068 and #066 (single run 24.629 → 29.361 s), keep the bounded readback, repeat on target hardware before release. No merge, push or deployment.
