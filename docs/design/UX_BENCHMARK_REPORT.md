# UX Benchmark Report

- **Status:** complete for the design review (2026-11-27). Evidence: [benchmark-saas.md](benchmark-saas.md) (Stripe, Paddle, Chargebee, Vercel, Rippling, Odoo, Dynamics 365, Linear, Attio, Plane, Ramp, Mercury, Notion) and [benchmark-specialist.md](benchmark-specialist.md) (Primavera P6 and Cloud, MS Project, Procore, Maximo, PHA-Pro, PHAWorks, LivePHA, GE APM, Dynamics 365 Finance and Supply Chain, SAP Fiori, NetSuite, Odoo MRP, Opcenter, SafetyCulture, Intelex, Cority, Enablon). Each claim there carries a source URL; claims without a source are marked [UNVERIFIED].
- **Method:** official documentation, help centres, changelogs and design-system sites; reviews only as labelled opinion. No sign-ups, no protected material, no proprietary code or visual assets copied. PAX keeps its own identity (DESIGN.md, ADR-017).
- **Gaps:** Rippling, Paddle and Mercury in-app UI; current PHA-Pro screens; SAP close cockpit; P6 EPPM dashboards; most products' exact visual styling.

## 1. What the leaders have in common

| Theme | Pattern | Evidence |
|---|---|---|
| Navigation | Global top bar + scope sidebar + in-context tabs; no deep app › area › table layering | Plane 2.0, Vercel, Linear; anti-pattern Dynamics |
| | Same links at company and project level; project as a filter | Vercel |
| | Sidebar shows only what is entitled and permitted; personal pins, recents, favourites | Ramp, Linear, Stripe, Notion |
| Finding and doing | ⌘K for actions and jumps, `/` for record search with typed filters shareable by URL, `?` shortcuts | Linear, Attio, Stripe, Vercel |
| Home | A task feed first (approvals, overdue, drafts), widgets second; expiring action banners | Ramp, Stripe, Plane |
| Tables | One view toolbar (filter AND/OR, group, sort, columns, density), personal views vs "save for everyone", inline edit, range paste, footer totals, keyboard multi-select with a bulk bar | Linear, Attio, Odoo, Notion, Dynamics |
| Records | Side peek with "3 of 120" stepping, full page for deep work, sticky condensed header, tabs, one activity/chatter component with field history | Attio, Linear, Notion, Dynamics, Odoo |
| Settings | Personal / Company / Module / Developer separated, never mixed with daily work | Stripe, Attio, Paddle; anti-pattern Rippling |
| Owner console | Separate shell, tenant switcher, environment badge, read-only "view as", activity log vs owner-only audit log, session-only flag overrides, go-live checklist | Stripe, Chargebee, Vercel |
| Assistant | One assistant, several entry points (side pane ⌘J, Ask on records, Home prompt, ⌘K); proposes, human confirms, within the user's permissions, audited, sources shown | Linear, Attio, Dynamics Copilot, Notion, Mercury |
| Scheduling | Grid synced with Gantt, tabbed details below, named layouts, drag to link and reschedule, several ways to edit logic, check-schedule diagnostics, XER/XML/Excel exchange | P6, Primavera Cloud, MS Project |
| HAZOP | Node › deviation › cause › consequence › safeguards › risk › recommendation; worksheet and tree views; unmitigated and mitigated risk on a matrix; cross-node registers; LOPA and bow ties from the worksheet; recommendations as tracked actions | LivePHA, GE APM, PHAWorks, PHA-Pro |
| Finance | Role workspace (tiles filter a tabbed list), period-close checklist with dependencies and deep links, post vs verify journals | Dynamics 365 Finance, NetSuite, SAP Fiori |
| Manufacturing | Touch-first floor terminal, job tabs, downtime with reasons feeding OEE, work-centre load | D365 Supply Chain, Odoo, Opcenter |
| HSE | Offline-first field capture, inspection templates with logic and actions from answers, rates with formula and base shown | SafetyCulture, Enablon, Intelex |

## 2. Pitfalls PAX must avoid

Steep learning curve and dense dated screens (P6) → progressive disclosure. Layered menus and jargon (Procore). Busy screens and a broken back button (Maximo) → every screen deep-linkable. Mobile apps that are a weaker copy (Enablon) and uploads that stop in the background (Procore). Worksheets trapped in one node (PHA-Pro) → registers and search. Gating core features by tier (Project for the web). Scattered settings (Rippling). Two parallel UIs (Chargebee). An assistant that acts without a preview.

## 3. How the findings shaped the two alternatives

Both alternatives implement the same patterns (they differ in surfaces, density and emphasis, see [PAX_DESIGN_SYSTEM](PAX_DESIGN_SYSTEM.md) §2), so the owner compares the look, not the capability. Where a pattern belongs to a module not yet built (billing, HAZOP, resources), the preview shows it labelled **Concept**.
