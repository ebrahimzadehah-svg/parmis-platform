# Design Review 2 — two executable alternatives

- **Status:** decided 2026-11-27: **alternative B (Premium Hybrid)**. The owner saw the difference mainly in the sidebar colour and delegated the choice (ADR-033). Published for the owner's consolidated design selection (2026-11-27). Code: `apps/design-review` (`@pax/design-review`). Synthetic data only; no real company data, no API calls, no AI provider.
- **Where:** staging, owner IP only: `https://staging.pax-parmis.fr/preview/app-design/` (alternative A: `/preview/app-design/a/`, alternative B: `/preview/app-design/b/`). Locally: `npm run dev -w @pax/design-review` → http://127.0.0.1:5186.
- **Publish:** `tools/deploy/api-staging.sh design-review` (refuses to publish if the /preview access rule is missing).

## How to review

The orange dashed bar at the bottom belongs to the review, not to the product. It switches **A · Premium Light** and **B · Premium Hybrid** on the same screen and data, the screen (1–12), the language (FA, EN, FR), light/dark, and density. Links name the alternative and screen: `#/a/schedule`, `#/b/schedule`.

| # | Screen | What works in the preview | Concept (labelled, not built) |
|---|---|---|---|
| 1 | Platform owner dashboard | Navigation, KPIs, attention feed, module board, activity | Revenue/MRR (billing not built), health figures are samples |
| 2 | Company management table | Saved views, search, filters, sort, columns, selection, bulk bar, side peek with stepping | Session-only flag override |
| 3 | Company workspace (My day) | Task feed, approvals, project cards, alerts, widgets, customise panel | Industry templates |
| 4 | Module launcher | Search, families, active / available / coming soon, pins | — |
| 5 | Project workspace | Dashboard with S-curve, milestones, critical work, cost, risks, team | — |
| 6 | Schedule workspace | Grid + Gantt, live recalculation with the server's engine, edits, drag, links, filters, zoom, baseline, data date, undo/redo, health checks | Import/export, resources, progress entry, layouts |
| 7 | Professional data grid | 2,000 rows virtualised, frozen columns, resize, reorder, sort, filter, group, inline edit, keyboard, copy, bulk, CSV export | Shared views on the server |
| 8 | Record detail panel | Side peek and full page, stepping, tabs, chatter, approvals, related records | — |
| 9 | Approval workspace | Tiles, tabs, list/detail, stepper, actions with reasons, bulk with totals | — |
| 10 | HAZOP study | Node tree, worksheet, risk matrix, registers, actions | Whole screen (risk module not built) |
| 11 | Roles and permissions | Matrix, members, effective access checker, template proposal | — |
| 12 | Ask PAX | Docked panel, context, sample answers, propose → confirm | Whole assistant (ADR-019; no provider) |

## What the owner decides

One choice: **A or B** (with any remarks, for example "B but with A's spacing"). After the choice, the shared components move into `packages/ui`, the customer app and the console adopt the shell and templates, and module development continues on this design (PAX_DESIGN_SYSTEM §10, ROADMAP update).
