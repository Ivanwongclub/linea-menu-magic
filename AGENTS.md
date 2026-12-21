# Architecture rules

- Keep the uploaded-model preview at `/model-preview` as a lazy-loaded public page outside the site shell; this isolates inspection of supplied models from editing and catalogue workflows.
- Reference uploaded preview OBJ files through Lovable Assets pointers and normalize cloned geometry only for display; this preserves source files and keeps large models out of the repository.

### Material & Finish Lab tuning

- Keep all per-finish appearance tuning adjustable in the Material & Finish Lab; do not hardcode finish-specific tone, tint, brushing, texture, oxidation, or similar visual corrections in preset/source maps.
- Preserve owner-provided WINC starting recipe values and factory identities separately from Lab tuning. Save user adjustments per finish in the Lab's validated local profile mechanism; expose reset to the owner-provided starting recipe.
- For the ten WINC recipe visual-tuning workstream, the owner-selected online reference image is the agreed appearance-acceptance standard; do not gate completion on obtaining a separate physical WINC sample. Preserve source attribution and do not falsely state that a third-party online image was manufactured by WINC.
- Finish-specific work may be split across multiple chats/agents, with one finish assigned per workstream to speed up the ten-finish programme. Use GPT-6 Luna Medium as the preferred default when available; keep the shared engine and canonical progress records coordinated.
- Every finish-tuning change must be implemented as a usable Material & Finish Lab function: expose an appropriate control, bind it to the actual shared renderer, include it in validated per-finish profile save/restore and reset behavior, and verify that it visibly affects rendering. Do not count a recipe/source-map adjustment alone as completed Lab tuning.
- After the ten finish recipes have completed their digital appearance tuning and verification, simplify and revamp the Material & Finish Lab interface to reduce clutter and explanatory text while preserving all working controls, renderer bindings, reference attribution, and simple/advanced access.

### CMS artwork compatibility

- Apply every artwork-related change to existing artwork and future CMS uploads through the same shared production paths. Never require per-upload code edits, fixed catalogue IDs, or a fixed number of models. Preserve original precision, approved Lab materials and private source permissions. Include an unseen CMS-style model in regression checks alongside current catalogue examples.
