# WIN-CYC SaaS design system

Version 1.0 · Handbook for designers and engineers

WIN-CYC uses a near-black and white interface to keep trim photography, material finishes, and the design itself easy to inspect. Public pages support discovery. Designer Studio supports selection, editing, and presentation. Catalogue administration supports accurate publishing and repeatable maintenance. All three use the same semantic foundations, with density and layout tuned to the task.

| Section | Use it to |
| --- | --- |
| [Foundations](foundations.md) | Choose color, type, spacing, layout, imagery, icons, and motion. |
| [Components](components.md) | Find an existing React component and check its API, states, and behavior. |
| [Product patterns](patterns.md) | Design a journey, screen, or system state using a WIN-CYC reference. |
| [Contribution](contribution.md) | Review implementation, accessibility, localization, and changes to the system. |

**Implemented** identifies a behavior or API in the repository. **Proposed** identifies a standard for new work or future adoption. **Legacy** identifies a compatibility surface or superseded product language.

## Interactive gallery

From the repository root, run `npm run dev` and open `http://localhost:8080/design-system.html`. Use the port printed by Vite if 8080 is occupied. The gallery renders shared React components with local fixtures. Its catalogue, forms, and editor examples run without a backend or account. A page reload resets demo state.

Use the [global stylesheet](../../src/index.css) and [Tailwind configuration](../../tailwind.config.ts) for token values, the [UI component directory](../../src/components/ui/) for API details, and the [route tree](../../src/App.tsx) for ownership and access boundaries.
