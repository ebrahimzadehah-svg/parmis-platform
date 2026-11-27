# Dashboard Architecture

- **Status:** proposal (2026-11-27). Preview: screens 1, 3 and 5 of `apps/design-review`.
- **Principle:** dashboards are built from **widgets** that declare what they need; the shell decides which to show from the company's entitlements, the user's permissions and the data that exists. A widget with no data shows an honest empty state, never zeros that look like results.

## 1. Widget contract

```ts
interface WidgetDefinition {
  key: string;                       // e.g. 'project-controls.s-curve'
  module: string;                    // owning module; shown only if entitled
  permission: string;                // checked on the server for the data request too
  scope: 'company' | 'project' | 'both';
  sizes: ('s' | 'm' | 'l' | 'xl')[]; // grid spans 3, 6, 9, 12 of 12
  period?: boolean;                  // reacts to the dashboard period filter
  filters?: string[];                // dashboard filters it understands (project, unit, legal entity)
  drill?: (ctx) => string;           // deep link to the list or record behind a figure
  data: (ctx) => Promise<WidgetData>;// one module API call, same checks as any request
}
```

Widgets come from module manifests (like permissions and routes today), so adding a module adds its widgets without changing the shell.

## 2. Layout and personalisation

- 12-column grid; a dashboard is an ordered list of `{ widget, size }`.
- **Layers:** product default per industry template → company default (administrator) → personal layout. "Reset to company default" always available.
- Personal changes: show/hide, reorder, resize, period (week, month, quarter, custom), filters (project, unit). Saved views can be personal or shared.
- Stored as user settings (`core_user_settings`, already built) and company settings.

## 3. Industry templates (progressive)

EPC and construction · Manufacturing · Trading and distribution · Professional services · Oil and gas · Petrochemical and refining · Energy · HSE and risk consulting. A template is only a starting layout; it never shows widgets of modules the company does not have.

## 4. Widget types

KPI card with trend and good/bad delta · trend chart · S-curve · data table (top N with link to the full list) · progress list · alert/exception list · approval queue · upcoming activities and milestones · heat map (risk) · map (sites, planned). Every figure links to the records behind it.

## 5. Rules

1. Same tenant, role and scope checks as the module API; no widget reads across modules' tables.
2. No misleading indicators: inactive module → not shown; no data yet → empty state with a next step; concept widgets labelled.
3. Performance: one request per widget, cached per period; dashboard paints within 1 s on staging hardware (target to measure).
