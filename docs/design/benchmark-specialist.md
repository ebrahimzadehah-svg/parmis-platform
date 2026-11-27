# Benchmark of specialist industrial workspaces (source material for UX_BENCHMARK_REPORT)

Research from official documentation, help centres and review sites (reviews are marked as opinion). Gaps that could not be verified are listed at the end. Collected 2026-11-27 for the PAX design review.

## 1. Oracle Primavera P6 (Professional and EPPM web)
- Activities window: independent top and bottom layouts (top: Activity Table, Gantt, Activity Network, Usage Spreadsheet; bottom: Activity Details, Trace Logic, usage profiles). Named layouts, export/import; Edit, Assign, Layout Options toolbars; combinable filters with a built-in lookahead; Gantt bar filters; grouping by field, hierarchy or WBS path with summary bands — https://docs.oracle.com/cd/G48902_01/client_help/en_US/activities_window.htm
- EPPM web Activities: Grid, Gantt, Network views and saved Views; toolbar Schedule (F9), Actions (Apply Actuals, Baselines, Leveler, Store Period Performance, Check Schedule), Search, Download to Excel; tabbed detail windows (General, Status, Relationships, Assignments, Steps, Codes, UDF, Trace Logic, Update History, Notebooks, Issues, Risks, Documents, Discussion, Expenses) — https://docs.oracle.com/cd/G48897_01/p6help/en/89935.htm
- Data entry: drag Gantt bars; relationships in Gantt, Network or Activity Details; "Dissolve" reconnects predecessors to successors; "Link Selected Activities" defaults to FS; Excel template import. Import XER, P6 XML, MSP XML with Create New / Update / Replace / Add-into — https://docs.oracle.com/cd/G48897_01/p6help/en/101760.htm
- Navigation: EPS tree; several projects open; Open Dependent Projects. Progress Spotlight; baselines; WBS earned value; Check Schedule.
- Opinion: depth praised; steep learning curve, dated interface, rigid report wizard — https://www.g2.com/products/oracle-primavera/reviews ; https://www.selecthub.com/p/ppm-software/primavera-p6/

## 2. Oracle Primavera Cloud
- Grid or Gantt view; in Gantt the table and chart stay in sync with a resizable divider; edit on the Gantt; hover tooltips; Week/Day to Year/Quarter timescales; Progress Spotlight; autosave — https://docs.oracle.com/cd/E80480_01/help/en/user/178416.htm ; https://docs.oracle.com/cd/E80480_01/help/en/user/101996.htm
- Opinion: "technical and utilitarian" — https://www.capterra.com/p/145503/Oracle-Primavera/reviews/

## 3. Microsoft Project
- Desktop split view (Details); top view drives bottom (Gantt over Task Form) — https://support.microsoft.com/en-US/project/split-a-view-in-project-desktop ; Team Planner, Resource Usage, Timeline — https://support.microsoft.com/en-us/project/choose-the-right-view-of-your-project-schedule
- Project for the web / Planner premium: Grid, Board, Timeline; drag a connector or Shift-select + Add dependency; drag bars — https://support.microsoft.com/en-us/project/what-can-you-do-with-project-for-the-web ; https://support.microsoft.com/project/build-a-project-in-grid-and-timeline-views
- SS/FF/SF limited to higher licences (2023; current state unverified) — https://techcommunity.microsoft.com/blog/projectblog/advanced-task-dependencies-in-project-for-the-web/3770480

## 4. Procore
- Tools per project; Project Overview flags risks, open items, RFI/Submittal insights, Quick Create (RFI, Submittal, Daily Log, Observation, Punch) — https://v2.support.procore.com/process-guides/about-the-project-overview
- RFIs: ball-in-court, distribution list e-mails, official response — https://support.procore.com/products/online/user-guide/project-level/rfi/tutorials/respond-to-an-rfi
- Daily Log: reorderable sections, automatic weather, manpower per vendor — https://procore.com/quality-safety/daily-log
- Drawings: revision navigation, sheet hyperlinks (beta), markups linked to items — https://support.procore.com/products/online/user-guide/project-level/drawings/tutorials/link-items-on-a-drawing
- Budget: configurable views with source, standard and calculated columns; negatives in red — https://support.procore.com/products/online/user-guide/project-level/budget/tutorials/about-the-procore-standard-budget-view
- Opinion: one place for data; layered menus overwhelm new users; photo uploads stop in background — https://capterra.com/p/56250/Procore/reviews/

## 5. IBM Maximo Application Suite
- Role work centers (Supervisor Kanban, Technician, Requestor, Analyst) — https://www.ibm.com/support/pages/bilog-new-maximo-work-center-faqs ; https://www.ibm.com/support/pages/maximo-and-kanban-who-knew ; MAS mapping — https://www.ibm.com/support/pages/node/6830307
- Maximo Mobile: automatic online/offline switching — https://www.ibm.com/support/pages/node/7158973
- Work order tabs: Plans, Actuals, Related Records, Log, Failure Reporting (training material; current MAS names unverified) — https://www.ibm.com/docs/en/SS5GME_cd/hse/plusgwo/t_create_wos.html
- Opinion: very busy UI; back button breaks — https://www.capterra.com/p/240578/IBM-Maximo/reviews/

## 6. HAZOP / PHA
- Method: node, design intent, parameter × guideword = deviation, causes, consequences (no safeguards), safeguards, risk matrix, recommendations — https://safeche.engin.umich.edu/tutorials/hazop-tutorial
- Sphera PHA-Pro (vendor): linked diagrams and worksheets, HAZOP-to-LOPA templates, criticality matrix, Recommendations Manager, libraries, Word/Excel/HTML reports — https://sphera.com/process-hazard-analysis-pha-pro-hazop ; older guide: spreadsheet worksheets awkward across nodes
- Primatech PHAWorks: LOPA inside the worksheet (tag scenario, IEF, tolerance, IPLs), automatic LOPA maths, colour matrix, bow ties from worksheet, duplicate detection — https://primatech.com/software/phaworks
- RiskAlive LivePHA: grid (desktop) and tree (mobile) views, deduplicated registers of causes, safeguards and recommendations, merging, history, search by tag, risk filter drawer, 34 optional columns, shareable filtered links — https://intercom.help/riskalive/en/articles/6159375-livepha-platform-navigation-and-features
- GE Vernova APM Hazards Analysis: System/Node → Deviation → Cause → Consequence → Risk and Safeguards; unmitigated and mitigated rank; safeguards linked to equipment and instrumented functions; LOPA sync — https://www.gevernova.com/software/documentation/cloud-apm/euc/hazards-analysis-components-in-hazards-analysis.html

## 7. Finance
- Dynamics 365 workspace pattern: summary tiles, tabbed list, charts, related links — https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/user-interface/workspace-form-pattern ; period close workspace: schedule selector, tiles (past due, due today, blocked, remaining), padlock for dependencies, deep links, attachments, templates with relative due dates — https://learn.microsoft.com/en-us/dynamics365/finance/general-ledger/financial-period-close-workspace
- SAP Fiori floorplans (Overview Page, List Report, Analytical List, Object Page, Worklist, Wizard) — https://www.sap.com/design-system/fiori-design-web/v1-96/page-types/floorplans/when-to-use-which-floorplan ; post vs verify journal entries
- NetSuite role dashboards with KPI meters, reminders, reconciliation portlets — https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N577248.html ; Period Close Checklist with ordered locks — https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N1455781.html

## 8. Manufacturing
- D365 production floor execution: touch-first, badge sign-in, All/Active/My jobs/My machine tabs, status icons, quantities, report progress with keypad, scrap with reasons, downtime reasons — https://learn.microsoft.com/en-us/dynamics365/supply-chain/production-control/production-floor-execution-use
- Odoo Shop Floor: work-center pages, operator panel with timers, work-order cards with step checklists; work-center OEE, capacity, Gantt planning — https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html ; https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/advanced_configuration/using_work_centers.html
- Siemens Opcenter: tile-based touch operator cockpit; Foundation OEE — https://www.siemens.com/en-gb/products/opcenter/execution/foundation-oee

## 9. HSE
- SafetyCulture: flagged responses, logic fields, actions from a response; offline only in the app — https://help.safetyculture.com/000111
- Intelex (vendor): offline incident reporting, TRIR/DART, OSHA logs — https://www.intelex.com/products/applications/incident-management-software-v2/
- Cority (vendor): offline incident and hazard reporting — https://www.cority.com/solutions/incident-management
- Enablon Go: 3-step incident wizard with photo and map pin; offline inspections; opinion: weaker than web — https://apps.apple.com/us/app/enablon-go/id914940490
- TRIR = cases × 200,000 / hours (https://injuryfacts.nsc.org/definitions/trir-total-recordable-incident-rate/); LTIFR = LTI × 1,000,000 / hours (https://data.safeworkaustralia.gov.au/node/33)

## Synthesis (24 patterns) and pitfalls
1. Split workspace: grid with synced Gantt, tabbed details below (P6, Primavera Cloud, MS Project, D365 PFE). 2. Named, shareable layouts (P6, LivePHA, Procore). 3. Group by hierarchy with roll-up bands (P6, LivePHA). 4. Many ways to link: drag, link selected (FS), predecessor/successor tabs, dissolve (P6, Project web). 5. Server calculation with diagnostics: check schedule, progress spotlight, baselines (P6). 6. XER, P6 XML, MSP XML, Excel with create/update/replace (P6). 7. HAZOP hierarchy in worksheet and tree views (LivePHA, GE APM, PHA-Pro). 8. Unmitigated and mitigated risk on a configurable matrix (GE APM, PHAWorks). 9. Deduplicated registers of causes, safeguards, recommendations linked to equipment tags (LivePHA, GE APM). 10. LOPA inside HAZOP and bow ties from the worksheet (PHAWorks, GE APM). 11. Recommendations as tracked actions with history (PHA-Pro, LivePHA). 12. Role workspace: tiles that filter a tabbed list, related links (D365, Fiori, NetSuite, Maximo). 13. Close checklist with dependencies, deep links, evidence (D365, NetSuite). 14. Post vs verify journals (SAP). 15. Ball-in-court items with distribution lists (Procore). 16. Quick create from project home (Procore). 17. Drawings and P&IDs as navigation (Procore, PHA-Pro). 18. Touch-first shop-floor terminal (D365, Odoo, Opcenter). 19. Machine context next to work: counters, downtime, OEE (D365, Odoo). 20. Kanban for supervisors, list for technicians (Maximo, Project web). 21. Offline-first field capture with automatic sync (Maximo, Enablon, SafetyCulture). 22. Inspection templates with logic and actions from answers (SafetyCulture). 23. HSE rates with the formula shown and selectable base (Intelex). 24. Daily log pre-filled with weather, manpower and scheduled tasks (Procore).
Pitfalls: steep learning curve and dense dated screens (P6) → progressive disclosure; layered menus and jargon (Procore); busy screens, broken back button (Maximo) → deep links and history; weaker mobile copy and background upload failures (Enablon, Procore); worksheets trapped in one node (PHA-Pro guide) → cross-node registers; gating core scheduling features by tier (Project web); silent offline limits (SafetyCulture); fragile report builders (P6).
Not verified: current PHA-Pro and PHA Leader screens; SAP Financial Close Cockpit; MAS Technician app screens; Opcenter operator screens; LTIFR built into Intelex or Cority; P6 EPPM and Primavera Cloud dashboards.
