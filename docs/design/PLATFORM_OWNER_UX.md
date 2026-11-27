# Platform Owner Console UX

- **Status:** proposal (2026-11-27). Current implementation: `apps/console` (ADR-028, Phase 4-A: overview, companies with creation wizard, catalogue, flags, staff, activity). Preview screens 1 and 2 in `apps/design-review`.
- **Principle:** a professional SaaS business administration environment (Stripe, Chargebee, Vercel patterns) that **never shows invented figures as real**. Revenue, billing, support and releases are planned capabilities: navigation shows them as "planned" and their widgets carry a Concept label until they are built and fed by verified data.

## 1. Information architecture

| Group | Area | State today | Next |
|---|---|---|---|
| Overview | Platform overview | Built (counts from the database) | KPI trends, attention feed, health tiles from real probes |
| Customers | Companies (tenants) | Built (list, wizard, detail, entitlements, overrides) | Saved views, bulk actions, side peek, read-only "view as company" |
| | Users | Staff built; customer users read-only planned | Cross-tenant user search for support |
| | Support | Planned | Tickets linked to companies |
| Product and revenue | Module registry, Commercial catalogue, Subscriptions | Built (ADR-029) | Version diff view, preview of impact on companies |
| | Pricing and bundles, Billing and revenue, Customer analytics | Planned (Phase 8; prices are an owner decision) | — |
| Operations | Feature flags | Built (default, kind and company rules) | Session-only override for support (Vercel pattern) |
| | Releases, Website content, PAX Intelligence | Planned | — |
| | System health, Security, Audit log | Activity log built | Health probes, security posture, audit export |
| | Platform settings | Partly built | — |

## 2. Patterns

- **Environment badge** next to the title (Staging / Production) and a different tile colour for the console.
- **Tenant as filter:** the same pages show all companies or one company.
- **Activity log vs audit log:** everyone with console access sees the activity log; the full audit with reasons and export is owner-only.
- **Read-only "view as company"**: support sees what the customer sees, without acting as them.
- **Go-live checklist** when a company moves from trial to active.
- **Every change asks for a reason** (already in the console) and appears in the activity log.

## 3. Dashboard (screen 1)

KPI row (active companies, trials ending in 14 days, active seats, modules in beta) with trends; needs-attention feed; companies by status and plan; module availability board; staff activity; system health tiles; revenue/MRR card labelled Concept with "sample data, billing not built".

## 4. Company management table (screen 2)

Saved views (All, Trials ending, Needs attention, Internal), search, filter chips, sortable columns, column visibility, multi-select with bulk actions behind confirmation, footer counts, side peek with stepping and tabs (overview with entitlements and their sources, users, activity), read-only view-as, session-only flag override (Concept).
