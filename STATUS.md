# Export Pro · P7.7–P7.8

Local dev only. P6 Lab recipes and mesh precision remain fixed. No merge, push or deployment. P3.3 remains for pre-production.

- Baseline 4cf6c658. See docs/export-pro-acceptance.md for thresholds and repeat policy. Shared scheduling, packed float bounds, final lossless encode overlap and bounded UV bake draws apply to future CMS uploads.
- 134 paired Chrome runs across 78 models. All GLBs matched the previous SHA-256. 64 faster, 14 slower. Sampled renderer RSS fell for 36, tied for 4 and rose for 38. All ten prior regressions improved in median time. Simulated CMS IDs 901 and 902 matched 004 and 008. Cancellation and retry passed for 066 and 068.
- Keep release on hold. Investigate 024 export time and 033 renderer memory, rerun affected gates, then verify real CMS publication and target hardware before release.
