# WIN-CYC ERP design system

Version 2.0 · Handbook for designers and engineers

WIN-CYC uses a near-black and white interface to keep trim photography, material finishes, and the design itself easy to inspect. Public pages support discovery. Designer Studio supports selection, editing, and presentation. Catalogue administration supports accurate publishing and repeatable maintenance. All three use the same semantic foundations, with density and layout tuned to the task.

| Section | Use it to |
| --- | --- |
| [ERP patterns and research](erp.md) | Understand the workbench, business documents, and operational workflows. |
| [Foundations](foundations.md) | Choose color, type, spacing, layout, imagery, icons, and motion. |
| [Components](components.md) | Find an existing React component and check its API, states, and behavior. |
| [Product patterns](patterns.md) | Design a journey, screen, or system state using a WIN-CYC reference. |
| [Contribution](contribution.md) | Review implementation, accessibility, localization, and changes to the system. |

**Implemented** identifies a behavior or API in the repository. **Proposed** identifies a standard for new work or future adoption. **Legacy** identifies a compatibility surface or superseded product language.

## Interactive gallery

From the repository root, run `npm run dev -- --host localhost --port 48179 --strictPort` and open `http://localhost:48179/design-system.html`. The ERP workbench opens to operational work. Choose **Design system** in its navigation to access the foundations and shared React examples. All samples use local fixtures. A page reload resets workflow decisions.

Use the [global stylesheet](../../src/index.css) and [Tailwind configuration](../../tailwind.config.ts) for token values, the [UI component directory](../../src/components/ui/) for API details, and the [route tree](../../src/App.tsx) for ownership and access boundaries.
