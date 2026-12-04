# Contribution

## Change the system

**Proposed.** Start with a specific user task across the public site, Studio, or catalogue administration. Choose the closest shared component and token, then compare its current callers. Keep feature-specific composition local until multiple use cases justify a shared API. Where a new variant is warranted, define when to use it, how it responds to state changes, and how existing callers migrate.

- Put shared semantic values in the existing stylesheet and Tailwind mappings. Use domain-specific module values for material or rendering behavior. [Stylesheet](../../src/index.css) · [Tailwind](../../tailwind.config.ts) · [Material renderer](../../src/features/finishes/swatch.ts)
- Put UI primitives in the shared component directory and workflow components with their feature. Update the relevant handbook entry and add or adapt a real gallery example for a shared API change. Mark the standard Implemented when the release behavior matches. [Shared components](../../src/components/ui/) · [Gallery entry](../../design-system.html)
- Ask the feature reviewer to check the interaction and copy, then verify affected surfaces before rollout. Keep references and migration notes with the change in Git.

## Accessibility review

**Proposed.** Review new work against WCAG 2.2 AA. Run through the entire task with Tab, Shift+Tab, Enter, Space, arrows where expected, and Escape for dismissible overlays. Check accessible names, intent, label links, error descriptions, live announcements, focus visibility, and focus return. Ensure sticky regions, sheets, and overlays leave the focused control visible. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [Dialog reference](../../src/components/ui/dialog.tsx) · [Form adapter](../../src/components/ui/form.tsx)

| Check | Review |
| --- | --- |
| Contrast and states | Meet 4.5:1 for normal text and 3:1 for large text. Apply 3:1 to relevant control boundaries and state indicators. Review hover, focus, selected and error states against their actual surfaces. |
| Pointer targets | Aim for at least 44 × 44 CSS px for primary touch actions as a WIN-CYC design preference. Apply the WCAG AA 24 × 24 CSS px minimum and its exceptions where appropriate, including dense tools. |
| Drag and precision | Provide a single-pointer alternative to required dragging, such as move buttons. Verify keyboard alternatives independently. Pair sliders with exact numeric entry when precision matters. |
| Reflow and motion | Review at 320 CSS px and 200% text zoom, respect reduced motion, and verify responsive overlays stay usable. Allow local horizontal scroll for data that needs a two-dimensional layout. |
| Feedback | Announce meaningful changes through an appropriate live region. Keep recoverable errors near the task and avoid duplicate announcements across toast and inline UI. |

[Contrast](https://www.w3.org/TR/WCAG22/#contrast-minimum) · [Non-text contrast](https://www.w3.org/TR/WCAG22/#non-text-contrast) · [Dragging](https://www.w3.org/TR/WCAG22/#dragging-movements) · [Target size](https://www.w3.org/TR/WCAG22/#target-size-minimum) · [Reflow](https://www.w3.org/TR/WCAG22/#reflow) · [Status messages](https://www.w3.org/TR/WCAG22/#status-messages)

## Language and interface copy

**Implemented.** The language provider supports `en`, `zh-Hant`, and `zh-Hans`, updates the document language, and falls back to English keys. Admin copy also has its own translation module. Use Workspace, Composition, Composer, and 3D Editor as defined in the product glossary. [Language provider](../../src/features/i18n/I18nProvider.tsx) · [UI copy](../../src/features/i18n/translations.ts) · [Admin copy](../../src/features/i18n/adminTranslations.ts) · [Naming conventions](../naming.md)

**Proposed.** Use a short verb and object for actions, such as “Save design,” and sentence case in source copy. Reuse full translation keys with variables so translations can reorder text. Use locale-aware formatting for dates and numbers and preserve explicit measurement units. At narrow widths and 200% text zoom, test real English, Traditional Chinese, and Simplified Chinese strings in titles, tabs, table actions, errors and confirm buttons. Allow wrapping and test with fallback fonts.

## Verify a contribution

Run the gallery with `npm run dev` and open `/design-system.html` on the Vite port. Check keyboard and pointer interactions on desktop and mobile. For Editor layout examples include widths immediately below and at 1024 px. Compare with the source screen where its required data is available. Run `npm run build`, confirm the development entry is absent from `dist`, and run `npx tsc --noEmit -p tsconfig.app.json` to detect changes to the TypeScript baseline. [Gallery source](../../src/design-system/main.tsx) · [Vite configuration](../../vite.config.ts)
