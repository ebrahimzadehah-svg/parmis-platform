# Specialist Workspace Patterns

- **Status:** proposal (2026-11-27). Each pattern is realised in a module's own phase and validated there; the design system only guarantees the building blocks. Preview: screens 6 (schedule, working), 7–8 (grid and record, working), 9 (approvals), 10 (HAZOP, concept).
- **Evidence:** [benchmark-specialist.md](benchmark-specialist.md) and the legacy inventory [LEGACY_PROJECT_CONTROLS_INVENTORY](../modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md).

| Pattern | Layout | Key interactions | Used by |
|---|---|---|---|
| **Executive dashboard** | Centred grid of widgets | Period and filter, drill-down, customise | Company home, project dashboard, CEO portfolio |
| **Planning and scheduling** | Full width: WBS grid synced with Gantt (resizable divider), tabbed details below (general, relationships with predecessors and successors, progress, resources, notes) | Keyboard grid editing, drag to move or resize, link by drag, filters (critical, near-critical, late, open, milestones), zoom, baseline and data-date lines, live recalculation with the server's engine, undo/redo, health checks (DCMA), layouts, XER/XML/Excel exchange | project-controls |
| **Financial and accounting** | Role workspace: tiles that filter a tabbed list; journal and reconciliation grids; period-close checklist | Post vs verify, reversal, drill from report to journal to source document, close tasks with dependencies, deep links and evidence | finance, contracts |
| **Inventory and warehouse** | Item list with stock by location; movement journal; scanning on mobile | Receive, issue, transfer, count; lot and serial; reservations | inventory (future) |
| **Manufacturing** | Planner: orders, material availability, work-centre load (Gantt by work centre); floor: touch terminal with job tabs | Start, report quantity, scrap with reason, downtime with reason, OEE | manufacturing (future) |
| **Engineering documents** | Register (MDR) with revisions and review status; viewer with markups; transmittals | Ball-in-court, distribution, client response codes, revision compare | engineering |
| **HAZOP and study environments** | Node tree, worksheet grid grouped by deviation, risk matrix, registers drawer, actions panel; tree view for mobile/review | Guideword library, unmitigated and mitigated risk, safeguards as IPLs, recommendations as tracked actions, session team and revision | risk |
| **Risk analysis** | Register with heat map, Monte Carlo results on the schedule | Score, treat, link to activities and costs | risk |
| **Asset and maintenance** | Asset tree and work orders; supervisor board, technician list; mobile offline | Plan, assign, actuals, failure reporting | equipment |
| **Human resources** | People directory, timesheets, payroll runs with approvals; self-service | Timesheet approval, payslip, leave | hr |
| **Approval and workflow** | Tiles + tabbed list + detail with stepper | Approve, reject with reason, return, delegate, bulk with totals, authority limits, SoD notices | workflow (all modules) |

**Rule:** no specialist workflow is forced into the generic list-and-form page; the generic grid and record panel are used where they fit (purchase orders, contracts, people) and specialist layouts where the work demands them.
