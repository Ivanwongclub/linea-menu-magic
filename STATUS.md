# Export Pro · P7.9–P7.10

Local dev only. P6 Lab recipes and mesh precision remain fixed. No merge, push or deployment. P3.3 remains for pre-production.

- 8/8 local gates passed against 4cf6c658. See docs/export-pro-acceptance.md for evidence and direct comparisons against 9b66e6c3. All 78 GLBs matched. 024 median download start improved 34.1% versus P7.8 and 033 median renderer RSS fell 22 MiB.
- Shared engine changes include word-wise atlas checks, bounded 2K/4K staging, and separate UV and tile widths under high pressure. No catalogue-specific overrides. Unseen CMS-style IDs 901 and 902 passed.
- Before release, verify real CMS publication, permissions and removal, run on target hardware and complete P3.3. No merge, push or deployment.
