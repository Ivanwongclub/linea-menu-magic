# Foundations

## Color and surfaces

**Implemented.** Values below are the HSL channels in the global CSS. Use the mapped Tailwind utility where available, or `hsl(var(--token))` in CSS. Foreground tokens are paired with the named surface. [CSS definitions](../../src/index.css) · [Tailwind mappings](../../tailwind.config.ts)

| Role | Light | Dark class |
| --- | --- | --- |
| `background` / `foreground` | 0 0% 100% / 0 0% 8% | 0 0% 5% / 0 0% 93% |
| `primary` / `primary-foreground` / `primary-hover` | 0 0% 4% / 0 0% 100% / 0 0% 18% | 0 0% 96% / 0 0% 4% / 0 0% 80% |
| `secondary` / `secondary-foreground` | 0 0% 96% / 0 0% 8% | 0 0% 11% / 0 0% 93% |
| `muted` / `muted-foreground` | 0 0% 94% / 0 0% 42% | 0 0% 14% / 0 0% 55% |
| `accent` / `accent-foreground` | 0 0% 10% / 0 0% 100% | 0 0% 90% / 0 0% 5% |
| `border` and `input` / `ring` | 0 0% 88% / 0 0% 10% | 0 0% 18% / 0 0% 85% |
| `card` and `popover` / their foregrounds | 0 0% 100% / 0 0% 8% | 0 0% 7% / 0 0% 93% |
| `destructive` / `destructive-foreground` | 0 72% 51% / 0 0% 98% | 0 62% 50% / 0 0% 98% |
| `nav-background` / `nav-foreground` / `nav-hover` | 0 0% 100% / 0 0% 8% / 0 0% 0% | 0 0% 5% / 0 0% 93% / 0 0% 100% |

The heritage surface is `40 20% 97%`. Tailwind's fixed `surface-secondary`, `inverse`, and `inverse-foreground` utilities are `0 0% 96%`, `0 0% 4%`, and `0 0% 96%`. The sidebar family has transparent background, black foreground and primary, white primary foreground, and grayscale accent, border, and ring. Sidebar and heritage values inherit the root definitions in the dark class. The CSS defines the dark palette, while the app root has no theme switch or theme provider. Use light for release review and treat full dark-mode support as **Proposed**. [App root](../../src/App.tsx) · [Tailwind mappings](../../tailwind.config.ts)

**Proposed.** Use background for the main canvas, secondary for grouped surfaces, muted foreground for supporting text, and primary for a task's lead action. Use a text label for statuses and add a symbol, outline, or fill when it improves recognition. Reserve destructive styling for errors or harmful actions. Light muted text on white measures about 5.3:1. Light border on white measures about 1.3:1 and is suitable as a decorative divider. Where the control boundary communicates presence or state, add a treatment that meets non-text contrast. Check each interaction state against its actual background. [WCAG contrast](https://www.w3.org/TR/WCAG22/#contrast-minimum) · [WCAG non-text contrast](https://www.w3.org/TR/WCAG22/#non-text-contrast)

**Implemented.** Color also represents product material and model selection. A finish swatch can use a product photo or render from color, metalness, roughness, and anisotropy. Viewport selection uses a dedicated outline pass. **Proposed.** Label swatches with the finish name, communicate selection through the corresponding layer or part control, and preserve visibility across light and dark materials or camera backgrounds. [Finish renderer](../../src/features/finishes/swatch.ts) · [Selection outline](../../src/features/editor/components/PartSelectionOutline.tsx)

## Type and density

**Implemented.** The stack is Poppins, Noto Sans TC, and the system sans serif fallback. The public document loads Poppins and declares Noto Sans TC as a fallback. Display text uses Tailwind `text-4xl`, `md:text-5xl`, and `lg:text-6xl` with bold weight and tight tracking. The section label uses 11 px at 0.12 em tracking. The table shows the shared compact sizes.

| Token | Size | Line height |
| --- | ---: | ---: |
| `micro` | 8 px | 1.2 |
| `tiny` | 9 px | 1.3 |
| `caption` | 10 px | 1.4 |
| `label` | 11 px | 1.4 |
| `body-sm` | 13 px | 1.6 |
| `body-md` | 14 px | 1.6 |
| `nav` | 15 px | 1.4 |

**Proposed.** Use 14–16 px for primary reading and field labels. Reserve the smallest type for secondary technical metadata. Use display styles on public editorial surfaces and compact headings in work tools. Allow translations to wrap, especially in tabs, action groups, and error messages. Keep sufficient hit area around compact icons. [Type scale](../../tailwind.config.ts) · [Section styles](../../src/index.css) · [Font loading](../../index.html)

## Layout, borders, and elevation

**Implemented.** Tailwind breakpoint minimums are 640, 768, 1024, 1280, and 1536 px. The generic mobile hook uses 768 px. The shared public section wrapper caps content at 1280 px, uses 24 px inline gutters and expands them to 32 px at 1024 px. Its section blocks have 96 px vertical padding. The fixed header height token is `calc(5rem + 1px)`. The 3D Editor switches from a three-stop bottom sheet to a dock at 1024 px. The dock defaults to 360 px and clamps to 280–560 px. The narrow viewport reserves a 200 px model area when space allows.

The base radius is 4 px. Mapped large, medium, and small radii are 4, 2, and 0 px. The default Button is square. The menu shadow is `0 8px 24px rgba(0,0,0,0.06)` and the card shadow is `0 8px 32px rgba(0,0,0,0.12)`. [Public layout](../../src/index.css) · [Mobile hook](../../src/hooks/use-mobile.tsx) · [Workspace layout](../../src/features/editor/lib/workspaceLayout.ts) · [Button](../../src/components/ui/button.tsx)

**Proposed.** Prefer the existing 4, 8, 12, 16, 24, and 32 px Tailwind spacing steps for new SaaS layouts. Group related field controls with 8–12 px spacing, use 16–24 px between groups, and give page regions 24–32 px. Use borders for persistent surfaces and reserve elevation for overlays or raised media. At narrow widths wrap actions and confine wide-table scrolling to its own region. Use a single clear heading and primary action per task region. [Workspace reference](../../src/pages/DesignerStudioWorkspace.tsx) · [Table wrapper](../../src/components/ui/table.tsx)

## Icons, imagery, and motion

**Implemented.** Components use Lucide icons and the layout wordmark identifies WIN-CYC Group Limited. Public pages use editorial and product imagery and select optimized derivatives through the image component. Existing timing tokens are 180, 420, 680, and 900 ms, with expo, quart, soft, and spring curves. The global stylesheet includes reduced-motion overrides for several effects. Individual component transitions may use different durations. [Wordmark](../../src/components/layout/BrandWordmark.tsx) · [Image component](../../src/components/ui/OptimizedImage.tsx) · [CSS timings](../../src/index.css)

**Proposed.** Use 16 px icons in ordinary controls, with accessible names for every icon-only action and text beside ambiguous symbols. Lead with authentic product imagery. Keep consistent crops in grids and show finish, angle, scale, and construction details where they matter to the decision. Caption images or use descriptive alternative text when they carry information. Keep feedback immediate and use longer motion only for editorial entrances. Respect reduced motion for drawers, transitions, skeletons, and any auto-rotation. [WCAG non-text content](https://www.w3.org/TR/WCAG22/#non-text-content)
