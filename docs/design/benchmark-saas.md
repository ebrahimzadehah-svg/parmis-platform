# Benchmark of SaaS administration and modern enterprise UX (source material for UX_BENCHMARK_REPORT)

Official docs, help centres, changelogs and design-system sites; nothing signed in or submitted. [UNVERIFIED] marks claims without a source. Weak coverage: Rippling, Paddle, Mercury UI, and visual traits in general. Collected 2026-11-27.

## Stripe Dashboard
- Sidebar in three layers: core objects; Shortcuts (recents you can pin); Products with "More"; `?` shortcuts — https://docs.stripe.com/dashboard/basics
- Sandboxes from the account picker, isolated users and keys — https://docs.stripe.com/sandboxes
- Search: typed field filters (`email:`, `amount:>149`, `is:invoice`), negation, URL-shareable, cross-account in Organizations — https://docs.stripe.com/dashboard/search
- Home: chosen analytics widgets plus important notices. Lists filter and export. Customer page gathers related objects.
- Apps: ContextView drawer beside content (default), FocusView for long tasks with backdrop, SettingsView; restricted styling for consistency — https://docs.stripe.com/stripe-apps/design
- Settings split Personal / Account / Product; developer Workbench separate.

## Paddle (thin)
- Sidebar with expandable sections (Catalog > Products); separate Developer tools; sandbox and live are separate accounts — https://developer.paddle.com/build/tools/sandbox

## Chargebee
- Test site and Live site switched from the site name; only admins activate Live; go-live checklist — https://www.chargebee.com/docs/billing/2.0/getting-started/sites-intro
- Two UIs (Leap and Classic) switchable per user (anti-pattern long term) — https://www.chargebee.com/docs/billing/2.0/kb/site-configuration/how-to-switch-between-interfaces-in-the-chargebee-site

## Vercel Dashboard
- Resizable, hideable sidebar replaced tabs; same links at team and project level, project as a filter; mobile floating bar — https://vercel.com/changelog/new-dashboard-navigation-available ; https://vercel.com/changelog/dashboard-navigation-redesign-rollout
- Project/team switcher; contextual ⌘K (doc page returned 404; from search snippet)
- Activity Log (all plans) vs Audit Logs (owner, metadata, log drains) — https://vercel.com/docs/activity-log ; https://vercel.com/docs/audit-log
- Flags Explorer: session-only overrides — https://vercel.com/docs/flags/flags-explorer

## Rippling (largely unverified)
- `/` global search; mobile bottom bar — https://www.rippling.com/blog/august-2024-product-updates
- Rule-based Supergroups with "why is someone in or out" — https://www.rippling.com/blog/april-2025-product-updates
- Reviews: navigation scattered as modules grow (G2 summary)

## Odoo
- Search bar with Filters / Group By / Favorites; OR within a group, AND across groups; stacked group-bys; shared favorites — https://www.odoo.com/documentation/18.0/applications/essentials/search.html
- Chatter on every record: message, internal note, activities, attachments, followers, automatic field-change log — https://odoo.com/documentation/18.0/applications/productivity/discuss/chatter.html
- Activities counter in the top bar (Late / Today / Future) and activity grid — https://www.odoo.com/documentation/18.0/applications/essentials/activities.html
- Editable lists and multi-edit with confirmation (third-party source)

## Microsoft Dynamics 365 / Power Apps
- App, Areas, tables; Recent (10) and Pinned; collapsible sitemap — https://learn.microsoft.com/en-us/power-apps/user/navigation
- Lists: checkbox selection, command bar, column sort/filter, advanced filter, export; infinite-scroll editable grid — https://learn.microsoft.com/power-apps/user/modern-fluent-design
- Record form: tabs, Related, header fields, required/recommended/read-only markers, record set navigation, reference panel, error bar that jumps to field
- 2026 refresh: condensed sticky header, three density options, brand colour on header only, no dark mode
- Copilot side pane from the header on any page; full-page Copilot; admin enablement — https://learn.microsoft.com/en-us/dynamics365/sales/use-sales-copilot
- Fluent 2: 260 px navigation, overlay under 640 px, 4 px spacing base — https://fluent2.microsoft.design/layout
- Anti-pattern: app > area > table layering

## Linear
- Workspace > teams; views are saved filters — https://linear.app/docs/conceptual-model
- Personalised sidebar (reorder, hide, More, unread count or dot) — https://linear.app/changelog/2024-12-18-personalized-sidebar ; dimmer sidebar so content stands out (2026) — https://linear.app/changelog/2026-03-12-ui-refresh ; less noise, more density (2024) — https://linear.app/changelog/2024-03-20-new-linear-ui
- Inbox with Priority tab, snooze, keyboard — https://linear.app/docs/inbox
- Display options: list/board, group and sub-group, properties; personal until "Set as default" — https://linear.app/docs/display-options ; Space opens peek — https://linear.app/docs/peek ; keyboard multi-select and bulk bar — https://linear.app/docs/select-issues
- Linear Agent with Cmd/Ctrl J; agent edits highlighted for review; credits — https://linear.app/changelog/2026-03-24-introducing-linear-agent ; https://linear.app/changelog/2026-07-23-agent-assisted-editing

## Attio
- Workspace switcher, `/` search, ⌘K contextual actions, single-key shortcuts, inbox, favourites; Account vs Workspace settings — https://attio.com/help/getting-started/navigating-your-workspace
- Tables: inline edit, column add/drag/hide/resize, range select and paste, footer calculations; And/Or filters saved per view — https://attio.com/help/reference/managing-your-data/views/create-and-manage-table-views
- Record page: resizable attribute sidebar with field history; tabs; side preview "1 of 500" with arrow stepping — https://attio.com/help/reference/managing-your-data/records/create-and-view-records
- Ask Attio in sidebar chats, top-right of records and lists, Home, ⌘K; can take actions — https://attio.com/help/reference/attio-ai/ask-attio/chat-with-ask-attio

## Plane
- Fixed global top bar (search, inbox, workspace, preferences); sidebar with chosen projects; project features as horizontal tabs; icon rail — https://plane.so/blog/introducing-plane-navigation-2
- Home with quicklinks, recents, stickies; layouts list/board/calendar/table/Gantt; display options; saved views — https://docs.plane.so/core-concepts/issues/display-options

## Ramp
- Home replaced Inbox: task feed (approvals, missing items, drafts, recommendations), insights, shortcuts, FYIs, right sidebar, expiring banners — https://support.ramp.com/introduction-to-homepage
- Navigation shows only products and permissions you have; "Ask Ramp" first help option — https://support.ramp.com/ramps-navigation-admin-view ; bulk approve

## Mercury
- Mercury Command: actions prepared for review, "nothing happens without your approval", existing approval rules apply, logged — https://mercury.com/blog/introducing-mercury-command ; no elevated permissions (help page 403; from search snippet)

## Notion
- Sidebar tabs Home, Chats, Meetings, Inbox, Search; reorderable Home sections; pinned database views — https://www.notion.com/help/sidebar
- Views table/board/timeline/calendar/list/gallery/chart; personal vs "save for everyone"; side peek / center peek / full page — https://www.notion.com/help/views-filters-and-sorts
- AI from a floating icon, the sidebar, Shift+Cmd+J; source scoping — https://www.notion.com/help/guides/everything-you-can-do-with-notion-ai

## Synthesis (22 recommendations)
1 Three nav layers: global top bar, scope sidebar, in-context tabs (Plane, Vercel, Linear). 2 Same links at company and project level, project as filter (Vercel). 3 Personalised sidebar; hide what is not entitled or permitted (Linear, Notion, Attio, Ramp). 4 Pinnable recents (Stripe, Dynamics). 5 ⌘K for actions, `/` for typed record search with URL-shareable queries, `?` cheat-sheet (Linear, Attio, Stripe, Vercel). 6 One inbox with priority, snooze, keyboard; Late/Today/Future counter (Linear, Odoo, Notion). 7 Home is a task feed first, widgets second (Ramp, Stripe, Plane). 8 Expiring action banners (Ramp). 9 One view toolbar: filters AND/OR, group, sort, properties, density; personal views vs "save for everyone" (Linear, Notion, Odoo, Attio, Plane). 10 Spreadsheet-style editing, range paste, footer calculations, bulk edit with confirmation (Attio, Odoo, Dynamics). 11 Keyboard multi-select and bulk bar (Linear, Ramp, Dynamics). 12 Layout switcher per module (Plane, Odoo, Linear). 13 Side peek by default with "3 of 120" stepping, full page for deep work (Attio, Linear, Notion, Dynamics). 14 Standard record layout: sticky condensed header, attribute panel, tabs, field markers, error bar (Dynamics, Attio). 15 One activity/chatter component everywhere (Odoo, Attio). 16 Settings separated Personal / Company / Module / Developer (Stripe, Attio, Paddle; anti-pattern Rippling). 17 Context drawer vs focus view (Stripe Apps). 18 Owner console as a separate shell with tenant switcher, read-only "view as tenant", environment badge (Stripe, Chargebee, Vercel). 19 Activity log vs owner-only audit log (Vercel, Stripe). 20 Feature flags with session-only support overrides and a go-live checklist (Vercel, Chargebee). 21 One assistant, several entry points: Cmd/Ctrl J side pane, Ask button on records, Home prompt, ⌘K item, @assistant (Linear, Attio, Dynamics, Notion). 22 Assistant proposes, human confirms, within the user's permissions, audited, admin can disable, sources shown (Mercury, Linear, Dynamics, Notion).
Visual: dimmed neutral sidebar (Linear 2026); one accent for primary actions, tenant branding limited (Dynamics, Stripe); 4 px grid and ~260 px nav (Fluent 2); 2–3 densities (Dynamics); dark mode from the start.
Anti-patterns: deep layering (Dynamics); scattered settings (Rippling); long sidebars expanding every project (Plane pre-2.0); two parallel UIs (Chargebee); AI that acts without preview.
Gaps: Rippling navigation and record pages; Paddle dashboard; Mercury banking UI; Odoo app grid and view switcher; most visual traits; Vercel command-menu doc (404) and Mercury help article (403) rest on search snippets.
