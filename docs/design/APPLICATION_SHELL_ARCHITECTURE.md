# Application Shell Architecture

- **Status:** proposal (2026-11-27); reference implementation `apps/design-review/src/shell`. Applies to the customer application and, with its own navigation, to the Platform Owner Console (ADR-028: separate build, staff identity, never mixed with customer sessions).
- **Evidence:** UX_BENCHMARK_REPORT §1 (navigation, finding and doing, settings, assistant).

## 1. Three contexts, never mixed

| Context | Who | Sidebar | Notes |
|---|---|---|---|
| **Platform owner** | PAX staff (console build, TOTP) | Overview · Customers (companies, users, support) · Product and revenue (module registry, catalogue, subscriptions, pricing, billing, analytics) · Operations (flags, releases, health, security, audit, website, PAX Intelligence, settings) | Planned areas are shown with a "planned" tag and disabled, never as working. Environment badge (Staging/Production). Reached only through the console URL; the customer app's company switcher shows it only to staff, as a link to the other application. |
| **Company** | Members of a company | My work (My day, Approvals, Inbox) · Favourites · Company work (modules the company is entitled to AND the user may use) · Recent projects · Company settings (administrators) | Works without projects or a head office (ADR-006): a trading company sees no project items. |
| **Project** | Members with access to the project | Back to all projects · project switcher · Project dashboard, Schedule, Progress, Site, Documents, Procurement, Contract and billing, Cost, Risk and HAZOP, Team | Only modules that work per project and are entitled; the same module keeps the same name at company level (project acts as a filter, Vercel pattern). |

## 2. Regions

```
┌ Sidebar (248 px; rail 60 px) ───────┐┌ Top bar (56 px) ───────────────────────────────────────────────┐
│ Workspace/company switcher          ││ ☰(mobile) Breadcrumb …… [Search ⌘K] [Ask PAX] [Approvals] [🔔]  │
│ [Search or jump ⌘K] [+ Quick create]│├────────────────────────────────────────────────────────────────┤
│ (project card + switcher)           ││ Page: centred template (max 1480) or full-width workspace     │
│ Sections …                          ││                                                                │
│ ─ Company settings (admins)         ││                                         ┌ Ask PAX panel 400 px┐│
│ ─ Help and support                  ││                                         │ (docked, end side)  ││
│ ─ User: language, theme, sign out   ││                                         └─────────────────────┘│
└─────────────────────────────────────┘└────────────────────────────────────────────────────────────────┘
Mobile (<768): sidebar becomes a drawer; bottom bar: Today · Approvals · Project · Search.
```

## 3. Capabilities

| Capability | Behaviour |
|---|---|
| Collapsible sidebar / compact rail | Toggle; rail shows icons with tooltips; choice remembered per user |
| Company switcher | Lists the user's companies (membership directory); staff see a link to the console |
| Project switcher | Popover with search, health dot and code; only visible projects (scenario 7) |
| Module launcher | "All modules" page: active, available to add (ask administrator), coming soon; pin to sidebar |
| Contextual navigation | Project context replaces the sidebar sections; modules add horizontal tabs inside their pages |
| Breadcrumb | Company › area › record; every level clickable; deep links survive reload and back/forward |
| Global search `/` and command palette ⌘K | Palette: go to, create, recent, Ask PAX; search: records with typed filters (planned) |
| Inbox, approvals, notifications | Counters in sidebar and top bar; notification popover with mark-all-read |
| Quick create | Daily report, purchase request, payment voucher, safety observation, letter, project — only those the user may create |
| Favourites and recents | Pinned pages and recent projects in the sidebar |
| Profile | Language (fa, en, fr), theme (light, dark), density, sign out |
| Help and support | Help centre, shortcuts sheet (`?`), contact support |
| Ask PAX | ⌘J side panel and Ask buttons in records; separate from search and from the palette (ADR-019) |

## 4. Rules

1. Show only authorised actions and entitled modules; never a greyed-out list of everything.
2. Settings live under Company settings (administrators) or the profile menu, never mixed with work.
3. Specialist workspaces use the full width; dashboards and records use the centred template.
4. Every screen has a stable URL; no state that cannot be linked.
5. Text in three languages; logical properties only; codes and amounts isolated LTR.
