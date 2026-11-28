# Changelog

All notable changes to PAX. Dates are Gregorian (Persian calendar in brackets). Releases on staging are named
`YYYYMMDD-HHMMSS-<commit>`; nothing is in production yet. Details of each package: [docs/phase3/PHASE3_PLAN.md](docs/phase3/PHASE3_PLAN.md);
every change on the host: [docs/ops/SERVER_CHANGELOG.md](docs/ops/SERVER_CHANGELOG.md); decisions: [DECISION_LOG.md](DECISION_LOG.md).

## [Unreleased] — Global UI/UX redesign (ADR-033), staging

### Visualization system (ADR-045) — 2026-11-27 [1405/09/06]
- Central chart layer in @pax/ui with a palette registry: default per the owner's brief (Mineral Sage, Warm Stone,
  Slate Blue, muted semantic colours, muted amber-to-red safety severity), the owner's five families and Paul Tol's
  schemes kept for comparison in the Lab; contrast and colour-vision deficiency tested (light and dark, CSS =
  TypeScript, 3:1 for every mark), semantic series roles (actual, planned, budget, committed, forecast, baseline...),
  shared tested arithmetic (zero baseline, missing data as gaps, waterfall, shares, variance by meaning).
- Components rebuilt or added: bar (grouped, stacked, budget-versus-actual overlap, target line, direct values), line
  and area, horizontal bars with references, bullet, progress, donut, waterfall, risk heat grid, sparkline, KPI strip,
  toggling dot legends, keyboard tooltips, click to drill down.
- Every existing chart moved to semantic roles; resource histogram and printed Gantt on the tokens; the on-screen
  Gantt stays an engineering exception. Owner console: Visualization Lab (demo data, themes, RTL/LTR, fa/en/fr, phone
  width). Design guide with audit and library evaluation: docs/design/VISUALIZATION_SYSTEM.md. ADR-046 records the
  enterprise-grade standard and the management profiles to come.

### Finance step F-1: the general ledger (ADR-050) — 2026-11-28 [1405/09/08]
- Books per legal entity: Iranian standard with the reviewed chart of the earlier version (308 accounts, group /
  general ledger / sub-ledger) or a French draft chart (PCG, to be reviewed), Persian or Gregorian fiscal years of
  twelve periods, book currency and decimals; floating details on four levels, ruled per account.
- Vouchers note → draft → checked → posted: exactly balanced, on active sub-ledger accounts with the details asked,
  foreign-currency lines with the rate of their date; posted by someone other than the author (Professional), numbered
  permanently and without gaps per fiscal year, never edited — corrected by a reversal voucher.
- Period closing (refused while vouchers of the period wait), reopening only with a reason; trial balance at three
  levels in 4 or 6 columns, account ledger with running balance, balance sheet and result of the year from posted
  vouchers only. Roles accountant and chief accountant. Selftest 540/540.

### QA/QC step Q-2: checklists, audits, incoming materials — 2026-11-28 [1405/09/08]
- Checklist templates of the company with sections, pass/fail, yes/no, number and text items, a note or photo asked on
  failure, conditional items and versions; checklists filled at a place, scored, failing on any failed item, raising a
  nonconformity or a punch item from a failed item.
- Quality audits of a place or of the company: auditor not auditing their own work (mandatory control), graded findings,
  report with its summary, closed only when every nonconformity found has its corrective action verified.
- Incoming materials: certificate checked before acceptance, concession with its agreement, a rejected lot raising a
  supplier nonconformity, supplier acceptance rates; cost of poor quality by currency. Selftest 526/526.

### QA/QC is a module of its own (ADR-049) — 2026-11-28 [1405/09/08]
- Quality assurance and control moves out of health and safety: its own module (`quality`), entitlement, permissions,
  management profile (independence, client concession, hold points) and API; the step Q-1 records, their corrective
  actions and files move with it. The HSE officer is back to safety only. An HSE audit section is planned later.

### Quality control, step Q-1 (ADR-048) — 2026-11-28 [1405/09/08]
- Inspection and test plans per work with hold, witness, review and internal points; a hold point not accepted stops
  later requests (override by quality control with its reason); inspection requests numbered, linked to points by id,
  results accepted, accepted with comments or rejected, new rounds; the requester does not record their own result.
- Nonconformities: containment, disposition approved by someone other than its author, client agreement for use as is
  and repair, cause, corrective actions on the shared register, closed only when verified with its actions closed.
- Punch list A/B/C closed by quality control, not by who did it; dossier of each work; first-time pass and other
  indicators. Quality tab in projects and sites. Selftest 514/514.

### Procedure-driven platform, phases 5b and 6: lessons and alerts, follow-up of actions, specialist validation (ADR-047) — 2026-11-28 [1405/09/08]
- Lessons learned and safety alerts: drafted (also from an incident), reviewed, published by a manager other than the
  author where independence applies, who confirms nobody can be recognised; numbered (SA-, LL-), sent to the company or
  everyone working at the chosen places, by notification and e-mail; reading confirmed person by person by a date,
  reminders, the publisher told who has not read it; withdrawn with its reason, never edited.
- Actions: reminder before the due date, notice on the day, overdue, escalation to the person who assigned it from a
  week late (weekly); effectiveness reviews followed up; each once, after 07:00 company time. Management of change: a
  marked action is not done before its MOC record is named.
- Man-hours for sites without a project, counted in their rates and the company's. E-mail of procedure steps, alerts
  and action follow-up through the existing channel. Work calendars screen (company and sites, holidays).
- Phase 6: specialist validation register (rules, indicators, classification, procedures, scenarios), per version,
  never edited, recorded by people only; shown where each rule is used. The reviews themselves await the specialists.
- Selftest 499/499.

### Procedure-driven platform, phase 5a: obligations, indicators, company-wide safety (ADR-047) — 2026-11-28 [1405/09/07]
- Reporting obligations: rules with jurisdiction, authority, legal reference, official page and date read (OSHA
  1904.39; France CSS R441-3 and Code du travail R4121-5), each marked "specialist review pending"; PAX suggests from
  the country and outcomes, a safety officer decides; the deadline follows the rule (trigger, Sundays and holidays not
  counted where the rule says so) and becomes a statutory deadline citing its source; nothing is sent by PAX.
- Indicator register (formula, base, scope, version, review) and company-wide safety page: every project and site,
  company rates from summed counts and hours (incomplete, not lower, when a site has no man-hours), response times,
  procedure deadline compliance by stage, the definitions of each indicator.
- Site statistics without a project. Selftest 475/475. Lessons learned and safety alerts follow (phase 5b).

### Procedure-driven platform, phase 4b: evidence and analysis (ADR-047) — 2026-11-28 [1405/09/07]
- Evidence: every file read is checked against its upload fingerprint (an altered file is not served; the attempt is
  logged and audited); legal hold with its reason keeps files linked and out of cleanup; who read which evidence file;
  confidential evidence hidden from record viewers; notes on evidence that never change the file. Migration 0050.
- Analysis: qualitative fault tree (AND and OR gates, structure checks, minimal cut sets, no probability); conditions
  and causal factors on the timeline (ECFA); twelve human and organizational factors, and a root cause about people is
  accepted only with them; barriers degraded or bypassed, with owner and safety-critical flag; 8D, PDCA and QRQC.
- Team roles with RACI and declared conflicts of interest; the independent reviewer is never the leader; preliminary
  findings kept apart from the final conclusions.
- Selftest 468/468.

### Procedure-driven platform, phase 4a: one action register (ADR-047) — 2026-11-28 [1405/09/07]
- Corrective and preventive actions of every module live in one register (workflow, migration 0049): safety actions
  and the follow-up items of forms were copied with their ids, files and history; the old tables stay untouched.
- Steps: implemented, verified by someone else, then the effectiveness review (effective, partly effective, not
  effective sends it back as a new round, residual risk recorded); simple follow-up items are completed; temporary
  controls end when their permanent action is effective. Completing is never the same as being effective.
- My tasks lists the actions a person owes, whatever module they come from. Action table and panel show the new steps.
- Web: one failing part of a page shows a message instead of blanking the app (error boundary).
- Selftest 460/460. Evidence versions and more analysis methods follow (phase 4b).

### Procedure-driven platform, phase 3: incidents on their procedure (ADR-047) — 2026-11-28 [1405/09/07]
- Incidents no longer need a project: a site, factory or plant reports and follows its own (Safety tab on the unit
  page); access, profile, numbering and alerts follow the place. Migration 0048 (additive).
- Flash report: when it was found, when the employer knew, the emergency response, what is still to verify.
- Every report runs the procedure of its place's profile; the steps of the case move its stages and none skips them
  (completing the investigation needs the analysis stage, closing needs the closing stage); stages without a step are
  finished from the timeline; the effectiveness stage finishes itself once every action is verified; reopening goes back
  to the analysis; classification and actions keep the procedure's data current and name stages that became required.
- A reportable notification becomes a statutory deadline of its own (never extended); the case page shows the procedure
  bar and the nearest deadline; stage buttons and requests for more time in the procedure tab.
- Selftest 456/456.

### Procedure-driven platform, phase 2: shared procedure infrastructure (ADR-047) — 2026-11-27 [1405/09/06]
- Deadline arithmetic in the time zone of a place: calendar and working hours and days, holidays, daylight-saving
  changes (tested for Paris, New York, Tehran), statutory rules in calendar time with their own trigger, live clocks.
- Work calendars for the company and for a site or facility when it differs (time zone, week, hours, holidays).
- Procedures: graphs checked before use (one start, an end, everyone reachable, someone responsible, limited returns,
  decisions with a default, parallel split and join, mandatory profile controls kept); runs pinned to a version with
  parallel stages, conditions judged on the record's data, returns to an earlier stage; three starter incident
  procedures (Essentials, Professional, Enterprise) whose durations are internal targets.
- Deadlines as records of their own (internal, statutory, contractual, insurance…) with source, trigger and an original
  due date never rewritten; ladders of reminders, warning, breach and escalation run as background jobs from Cron
  without anyone signed in; extensions with a reason, decided by another manager, never for statutory deadlines.
- Timeline of a run (lifecycle bar with parallel stages side by side, stages with original and revised deadlines,
  history) and "My tasks" across modules, on the home page and in the menu. Incidents are connected in phase 3.
- Migrations 0046 and 0047; Selftest 446/446.

### Procedure-driven platform, phase 1 (ADR-047) — 2026-11-27 [1405/09/06]
- Owner's amendment on enterprise incident management and procedure automation recorded as ADR-047.
- Architecture audit and gap analysis: what the workflow, jobs, notification, audit and documents modules already
  give, what is missing for a shared procedure engine (stages, parallel branches, hour-level and calendar deadlines,
  multi-level escalation, timeline, unified task inbox, shared actions), and the structural gaps of HSE (project
  required, no events, no local timezone, fixed lifecycle). Proposed design of the procedure engine and phase plan.
  Docs only; nothing operational changed.

### HSE phase C: investigation workspace and full corrective actions (ADR-046) — 2026-11-27 [1405/09/06]
- Investigation workspace per incident: scope, objectives, terms of reference, plan, team and methods; timeline of
  facts and hypotheses with sources; evidence register (E1, E2…) with files and chain of custody; interviews, the
  confidential ones read by the safety officers and the leader only; causes at five levels and six branches, linked to
  each other and to their evidence, each a hypothesis until a safety officer validates or rejects it (who and when are
  kept); views: list, five whys, fishbone, cause tree; barriers (prevention or mitigation, worked, failed, missing) with
  a bow-tie; findings and recommendations that become actions; report submitted by the leader and approved when the
  investigation is completed or at the management review.
- Completing an investigation needs a root cause validated by a person; a formal investigation (Enterprise profile or
  refinery and process plant, for categories 1 and 2 and high-potential events) also needs terms of reference, a team
  of two or more and a submitted report.
- Corrective and preventive actions: numbered (`{PRJ}-CAPA-0001`), with type, priority, level in the hierarchy of
  controls (warning when a high risk is answered only by procedures or protective equipment), cause, risk objective,
  responsible organisation, costs, effectiveness criteria and date; requests for more time with reason (high and
  critical ones decided by another safety officer), original due date kept; evidence of implementation, required for
  high and critical actions in Professional and above. Action details in a side panel.
- New controls: root cause validated (mandatory), extension approval for critical actions (mandatory), evidence for
  high-priority actions (Professional); the formal investigation control is now enforced. Requirements RQ-OHS-08 and
  RQ-OHS-09 (ISO 45001 8.1.2, 10.2). Migration 0045 carries earlier investigations into workspaces. Selftest 431/431.

### HSE phase B: professional incident case (ADR-046) — 2026-11-27 [1405/09/06]
- Quick report for everyone (event types, who was hurt by name only, how bad it could have been, photos, draft) and a
  full-page professional case for the safety officers (at-a-glance facts, lifecycle bar with only the possible steps
  and what blocks them; tabs for people affected, classification, investigation, actions, process safety, reporting,
  history).
- Lifecycle: draft, reported (preliminary), assessed (verified; investigation requirement fixed), investigating
  (leader, due date), management review (for high-potential or category 1 events always, by profile otherwise; never by
  the investigation leader), actions, closed, reopened with a reason, archived, void.
- Classification on separate axes: event types; actual and potential severity 0-5 in four dimensions (people derived
  from the people affected); each person's outcome; category; process-safety tier suggested from the consequences
  (structure of API RP 754 / IOGP 456 from public API material the owner provided) and confirmed by a person, release
  and cost thresholds from the company's licensed copy. Lowering any classification after the assessment needs a
  written reason; every change is kept in the case history.
- People affected in their own table; medical details shown to safety officers only; statistics count one case per
  person and one incident per event, third parties apart; high-potential count and PSE rates per 200,000 hours.
- Regulatory and client notification record with deadline and overdue flag. Migration 0044 (H-1 data carried over).
- Docs: HSE gap analysis, incident management architecture, classification model, validation scenarios A-L.

### Enterprise foundation, phase A (ADR-046) — 2026-11-27 [1405/09/06]
- Management profiles (Essentials, Professional, Enterprise & High-Risk) per module and per level (company, legal
  entity, operational unit, project): most specific setting wins, never below a minimum locked above or the risk floor
  of the place (refinery and process plant: Enterprise for safety). Shared engine (@pax/shared profiles.ts), company-core
  storage and API (migration 0043, sensitive permission company-core.management-profile.manage with step-up, audited
  with reasons), company settings page with per-module controls and an effective-profile preview.
- Controls registry: mandatory legal, safety, security and governance controls stay on in every profile. The safety
  module now follows its profile: independent verification of actions and the fix photo for high-risk observations
  from Professional (always at power plants, refineries and process plants); investigation before closing stays
  mandatory (scenario L in the selftest).
- Standards and compliance register (editions checked on 2026-11-27 for ISO 45001 + Amd 1:2024, ISO 14001:2026,
  OSHA 1904, API RP 754 3rd ed., IOGP 456 3rd ed.; others marked to verify) and requirement traceability matrix tied
  to controls, code and tests; owner console page; documents generated from code.
- Nine maturity stages (planned to commercially available); core services relabelled functional preview, site
  functional preview, HSE in development. Foundation documents in docs/architecture.

### Health and safety, step H-1 (PHASE6_PLAN 6.3a) — 2026-11-27 [1405/09/06]
- New module hse-quality. Numbered incidents (injury or illness, near miss, environmental, property damage) with
  potential, outcome per OSHA 1904.7 (first aid, medical treatment, restricted work, lost time, fatality), days away
  and restricted (cap 180), injured person with private cases, photos; notification to safety officers and project
  managers. Investigation (five whys or fishbone, root-cause categories, findings, team). An incident is closed only
  with its investigation, when one is needed, and every action verified or cancelled (ISO 45001 10.2).
- Incident categories by what happened (owner's request): 1 death, amputation or permanent disability; 2 lost
  time; 3 restricted work or medical treatment; 4 first aid; 5 assets or environment only; 6 near miss. Counted on
  the statistics; migration 0042 adds the "amputation or permanent disability" flag.
- Safety observations (unsafe act or condition, environmental, good practice) with category, risk, stop work, photos,
  assignee, due date and close-out; a high risk closes with a photo of the fix.
- Corrective and preventive actions: the owner marks done, a safety officer who is not the owner verifies, reopens as
  not effective, or cancels; overdue flagged.
- Safety statistics of a period: days without lost-time injury (to the end of the period), man-hours from approved
  daily reports (construction units by default) or manual figures that replace them for their days, TRIR, LTIFR,
  DART, severity, near misses, observation close rate, actions, leading counts; month by month; CSV exports.
- Legacy errors corrected: LTI counted per report instead of per case, TRIR on every incident, days without LTI from
  today, man-hours counted twice or from office units, "LTI" label showing lost days (H-D1 to H-D6).
- New role HSE officer; role updates for members, project managers, site roles and executives; the read-only role
  does not see safety data. Migration 0041. Docs: LEGACY_HSE_QUALITY_INVENTORY.md, hse-quality.md. ADR-044: the
  site parity gate signed provisionally.

### Site and daily reports, step S-2 (PHASE6_PLAN 6.3) — 2026-11-27 [1405/09/06]
- Materials of the project (code, unit, quantity required) and, per work, how much of each material a unit of work uses;
  deliveries of materials in the daily report (supplier, waybill); balance of materials from approved reports only
  (received, used, on site, still to deliver; filters for negative stock and unlinked materials; CSV export).
- Addenda to a sent or approved report (text and up to 4 photos) that never change the report or its approval.
- The client's certificate of each report (sent, approved, approved with changes, rejected; dates, reference, signed
  scan) with our decision on each figure he changed: an accepted or agreed figure replaces ours in the schedule's
  progress and in the consumption of materials, ours stays in the report. Changes not accepted go to a discrepancy
  register with follow-up status, owner, next action date (overdue flagged) and history.
- Stoppage log: numbered stoppages with cause, affected activities and responsible party; resolved, then confirmed by a
  supervisor or the site manager who did not record it, or voided with a reason; confirmed stoppages not caused by the
  contractor are counted as evidence of delay (count and days).
- Site dashboard (14 to 90 days): people, man-hours, machines and stoppage hours per day; days without lost-time
  injury, LTIFR and TRIR from approved reports. Sections of the form chosen per report unit. Migration 0040.

### Site and daily reports, step S-1 (PHASE6_PLAN 6.3) — 2026-11-27 [1405/09/06]
- Report units (phase × discipline) with reporters and approvers, the list of works linked to schedule activities.
- Daily reports: works by our crews, subcontractors or staff (listed or not), completed activities, people, office staff,
  machines, weather and safety, stoppages, notes, photos; autosave; copy from the previous report; numbers given on the
  first sending and kept; approval by the unit's approvers on the workflow engine (never on one's own report); what is
  left of a work counts reports waiting for approval; closed period respected; cancel with a reason, delete only a draft
  never sent; taking an approval back.
- Approved reports drive the schedule (percent and actual dates, one combination rule; event site.progress.reported).
- The day of the project and its print; report print with the company logo. Migration 0039; legacy inventory and design
  in docs/modules (LEGACY_SITE_INVENTORY.md, site.md).

### Forms F-3: files, signed copy, sent and received register, company logo — 2026-11-27 [1405/09/06]
- Documents shared service: upload with a type allowlist read from the content (PDF, images, Office, DWG/DXF, ZIP,
  CSV/text; never HTML, SVG, XML or programs), cleaned names, plan file size (25 MB by default), storage usage, links to
  records, downloads through the owner module as attachments only, Cron removal of unlinked files (migration 0037).
- Files field in the engine and the builder, attached files on twelve ready-made forms; signed copy and archive number
  (migration 0038); automatic outgoing letter numbers and the event forms.client.sent; sent and received register with
  CSV export (formula injection neutralised); punch list items followed as action items; company logo on printed forms.
- No virus scanning yet (open question Q-03, owner's decision).

### Forms F-2: form builder, approval routes, action items — 2026-11-27 [1405/09/06]
- Form builder for company forms: draft with named problems, immutable published versions carrying their own settings,
  start from blank, a ready-made form or a copy; fields, tables, column sums, conditions, calculated values, help text,
  action plans; live preview with the engine's checks; archive. Each company form is a request type of the family
  forms.custom.<key> with its own route.
- Approval route editor for every request type (stages, roles, named people, a person named in the form, quorum,
  deadline, amount or field conditions, route rules); publishing asks for the password again; back to the original.
- Action items from action-plan tables (the decisions of minutes): owner told, owner closes, writer told, voiding cancels;
  register with overdue and due-this-week; forms.action.manage for admin, executive and project manager.
- Migration 0036_forms_builder; selftest 341/341.

### Owner console, system and readiness (ADR-043) — 2026-11-27 [1405/09/06]
- System and security page: background work and event delivery (counts by kind, oldest waiting, retries, stuck,
  dead letters), sign-in security (users, two-step adoption, open sessions, locked accounts, 14-day chart, failure
  reasons, noisy sources as a count), audit chain check for every company (intact or broken only), usage against
  limits, release history (migration 0035_platform_releases, recorded at boot) and the honest PAX Intelligence state
  (no provider, no tool). Figures only through public APIs; the architecture rule allows exactly these calls.
- Module readiness board: built, released, on sale, in use, the next gate and the build order for every module.
- Website: the ecosystem ring holds the twenty modules without overlap (ordered by group, cards on two radii).

### Enterprise amendment, second step (ADR-043) — 2026-11-27 [1405/09/06]
- Forms for operational units: approval requests remember the unit (migration 0032), numbering series per unit
  (0033), forms filed for a unit with its own numbers (0034); unit-level approvers found and checked; one shared
  loader of the company structure; form roles v3 see the units they work in. Web: project-or-unit context in the form
  editor, forms tab on each unit, attaching an existing project to its unit. Selftest 315/315.
- Industry solutions (packages/shared industries.ts): six industries with structure, suite, KPIs (formula, unit,
  standard, owning module) and flows; console page Industry solutions (owner-only concept preview).
- Website (staging): eight new module pages with planned status, Industrial operations and energy group, nine
  industries, home wording for sites, plants, warehouses and portfolios; 119 pages.

### Unified enterprise architecture (ADR-043) — 2026-11-27 [1405/09/06]
- Capability map in code (packages/shared capabilities.ts, organization.ts): 238 capabilities (core services, modules,
  submodules, add-ons, industry extensions, suites, templates, country packs) with contexts, data ownership,
  dependencies and a development status kept apart from release and commercial status; CAPABILITY_MATRIX generated.
- New module ids, planned (migration 0030): portfolio, document-control, power-generation, trade, retail.
- Company core (migration 0031): operational units (site, factory, production line, power plant, refinery, warehouse,
  branch…) with owner, responsible department, parent and lifecycle; projects attached to the unit they build; basic
  portfolios of any kind with members of any kind, totals counted once, hidden members only counted, no cycles; the
  operational-unit permission scope (sub-units and attached projects; list filter equal to decisions). Role templates
  company-admin v5, executive v6, read-only v2.
- Web: Operations register and unit workspace, Portfolios, context switcher (company, portfolios, units, projects),
  menu entries only when useful. Console: product map tab. Docs: ENTERPRISE_ARCHITECTURE (gap analysis, target
  architecture, boundaries, ownership, integrations, industries, countries, roadmap, scenarios). Selftest 311/311.

### Forms on the workflow engine (6.2, step F-1) — 2026-11-27 [1405/09/06]
- Domain forms.ts (ADR-042): field types (text, long text, number, money, currency, date, time, choice, multiple choice,
  yes/no, person, schedule activity, link, table, section), required fields, limits, conditional fields, calculated
  days and hours, table sums, the amount that routes the approval, definition checks; form-templates.ts: the 20 legacy
  forms in fa/en/fr with their signature chains mapped to company roles and the kinds of client answer; 10 tests.
- Workflow: a participant named by a form field (`field:<key>`); the owning module reads a request's route and history.
  Numbering: a default series is created when a form is first numbered.
- Module `forms` (migration 0029): company copies of the templates with immutable versions; draft, send, withdraw,
  void, delete a never-sent draft; number on the first sending (D-74); personnel forms only for the person, the
  approvers, HR and management; client sending, due date, answer (codes 1–4, inspection, answer, NCR, receipt) and a
  new revision with the same number; preview of who will approve. Permissions forms.entry.create,
  forms.submission.view, forms.personnel.view, forms.client.respond, forms.approval.decide, forms.definition.manage.
  Eight new role templates (project manager, site supervisor, HR, finance, storekeeper, QC, document control,
  engineering lead); company-admin v4, executive v5, project-member v5.
- Web: Forms in the sidebar and as a project tab; register with clickable counters; picker; form editor with live
  checks and the approvers by name; form page with route and history, client box, mission report balance and the
  formal A4 print with signature boxes; the form inside the approval page. Selftest 297/297.

### Calendars, weights, look-ahead and schedule tools (PC-9) — 2026-11-27 [1405/09/06]
- Engine (D-04, ADR-040): chosen working days (ISO) and extra working dates in makeCal; activity calendars that stand
  on their own; legacy output unchanged (golden master green). Progress weights through the facade (manual or budget);
  lookahead.ts (readiness, PPC, reasons). 8 new domain tests.
- Migrations 0027 (activity calendars, project week, weighting, steps) and 0028 (weekly plans and commitments); API for
  weekly plans; steps set the percentage on the server; budget weights shared as shares only.
- Web: calendar editor with presets and day toggles, activity calendar and weight in the details, weighted steps,
  what-if strip, ready-made and saved views, network diagram, printed Gantt (A4 landscape, repeated headers), look-ahead
  tab with weekly commitments, closing a week, PPC trend and Pareto of reasons. Selftest 255/255.

### Change management (PC-8b) — 2026-11-27 [1405/09/06]
- Domain changes.ts (ADR-039): the legacy flow, trend risk and approved totals, the schedule part of a change (a new
  activity after the affected ones or lengthening them) and a baseline revision with only this change; 5 tests.
- Migration 0026 pc_changes; permission change.manage, project-controller template v7; register with TR/CR numbers,
  client decision with its own figures, applying in one transaction (approved cost into account budgets, schedule saved
  through the normal path, variation baseline made current); money only with cost.view.
- Web: Changes tab with indicators, register and trends, change dialog with the flow and applying. Selftest 248/248.

### Schedule quality, monthly report and period closing (PC-8) — 2026-11-27 [1405/09/06]
- Domain dcma.ts (ADR-038, C-140 to C-143): DCMA 14 points with the legacy thresholds, a real critical path test on a
  copy, CPLI and BEI against the baseline; 3 tests.
- Migration 0025 period closes; sensitive permission period.close, project-controller template v6; close up to the
  data date, reopen with a reason, both audited; progress, actual dates and costs inside a closed period refused with
  409 period-closed while plan edits stay possible.
- Web: live DCMA dialog from the schedule health chip; monthly report tab (summary, progress by WBS group with S-curve,
  EVM, milestones, work of the month, delays, costs, resources, look-ahead, DCMA, signatures) that prints on its own;
  period panel with history. Selftest 241/241.

### Cost control and earned value (PC-7) — 2026-11-27 [1405/09/06]
- Domain engine (evm.ts, ADR-037): base currency and rates, CBS (budget, committed, actual, remaining commitment, ETC,
  EAC, variance), PV from the cost-loaded plan on baseline dates, EV from activity budgets × progress, AC without
  advances, SPI, CPI, earned schedule and forecast finish, EAC by five methods, ETC, VAC, TCPI; costPicture shared by
  server and browser; 7 tests.
- Migration 0024: cost settings, cost accounts, commitments, costs, the cost account of a resource, EVM figures kept on
  progress points; permission cost.manage, project-controller template v5; API for settings, accounts, commitments and
  costs (409 for an account or commitment in use).
- Web: Cost and EVM tab (indicators, analysis, PV/EV/AC curve, SPI/CPI trend, planned and actual cost per month, CBS
  editor with accounts from resource kinds, commitments and costs, settings with rates); account column on resources.
  Selftest 233/233.
- Tender and price estimation recorded as a separate module, built last with the owner (ADR-036).

### Resources and cost (PC-6) — 2026-11-27 [1405/09/06]
- Five resource kinds (labor, equipment, material, subcontract, other) with unit, unit price and currency (ADR-035);
  company resource library and project resources in one table, migration 0023 (pc_resources, pc_resource_overheads,
  pc_assignments, internal estimated duration on activities); permissions resources.manage and cost.view (prices left
  out of the API without it); project-controller template v4, executive v3, read-only never sees costs.
- Domain engine (resources.ts): loading over the internal duration, overhead, capacity and over-allocation, costs by
  activity and by day, levelling within total float (forecast float with a data date) without moving the finish; 8 tests.
- Web: Resources tab (resource table, pick from the library, overhead, capacity and levelling applied as "start no
  earlier than", histogram with the capacity line, monthly and cumulative cost in the reader's calendar, cost by
  activity), Resources tab in the activity details, Cost column, company resource library page. Selftest 224/224.

### Milestones and contract scope (PC-5) — 2026-11-27 [1405/09/06]
- Contract scope of a project (permits, engineering, procurement, construction; ADR-034): migration 0021 on core_projects
  (all sections by default), PUT company-core projects/:id/contract-scope (project.manage, audited, event); the project
  dashboard shows and changes it; modules of a section outside the scope are hidden in the project, nothing is deleted.
- Migration 0022: responsible party, contract section (inherited from the parent) and completion evidence on schedule
  activities; saved with the schedule, evidence also with the progress (https links only).
- Milestones page: tiles by responsible party, filters and search, target date from the current baseline (else the
  plan), forecast, actual date, delay, status (done, done late, overdue, upcoming), evidence; record and add dialogs.
- Schedule workspace: responsible and section in the details and as optional columns; activities outside the scope
  marked "by others"; a row can be opened from the address. Selftest 214/214.

### Baselines (PC-4) — 2026-11-27 [1405/09/06]
- Baseline dates and variances in the scheduling facade (planned percentage against the current baseline, C-35; summaries
  span their children; activities added later have none), 4 domain tests. Migration 0020 baselines (Rev.0.., reason,
  internal/submitted/approved/revise/deemed, client response and reference, current flag, frozen JSON snapshot);
  create, make current, respond, read a snapshot; sensitive permission baseline.manage; project-controller template v3.
- Workspace: baseline menu, set baseline dialog, list of revisions with client response and compare (two versions or a
  version with the current plan), delays against the baseline, baseline columns, variance column and filter, baseline
  bars on the Gantt; project dashboard variance. Selftest 207/207.

### Progress (PC-3) — 2026-11-27 [1405/09/06]
- Scheduling facade passes progress to the verified engine: percent, actual dates and data date; returns planned and
  actual percentages, status (D-03: 100 % without an actual finish is reported), forecast dates and finish, the planned
  S-curve. Migration 0019 progress points (D-07); progress-only endpoint with its own permission; project-controller
  template v2. Workspace: data date in the header, progress tab, status and percent columns, progress fill and forecast
  line on the Gantt; project dashboard S-curve and progress KPIs. Selftest 202/202.

### Schedule import and export (PC-2) — 2026-11-27 [1405/09/06]
- packages/domain/src/io: one exchange model; Primavera P6 XER read/write, MS Project XML read/write, Excel .xlsx
  read/write and CSV, without new libraries (own ZIP reader with the platform's inflate, ZIP writer with CRC-32, a small
  XML reader that never resolves external entities). 11 tests including round trips and engine validation.
- Schedule workspace: import wizard (drop a file or paste from Excel, column matching in fa/en/fr with Persian digits,
  preview with counts, calculated finish and warnings, replace or append, one undoable edit) and export menu.

### Design B in the product — 2026-11-27 [1405/09/06]
- Alternative B (Premium Hybrid) chosen on the owner's delegation. Navigation tokens (graphite) with contrast tests and a
  `.nav-dark` scope in @pax/ui; compact density by default (user can choose comfortable).
- Customer app: new shell (company and project contexts, rail, drawer and bottom bar on mobile, ⌘K palette, quick create),
  My day on real data, module launcher, project dashboard from the calculated schedule, full-width schedule workspace on
  the real API (live calculation with the domain engine, grid and Gantt, editing, drag to move or resize, relationships,
  settings, undo/redo, health checks, save with version check). Console sidebar graphite.


### Design review 2 — 2026-11-27 [1405/09/06]
- International benchmark with sources (SaaS administration, modern enterprise UX, specialist industrial software) and
  eight design documents in docs/design (design system v2, shell, owner console, company workspace, dashboards,
  specialist workspaces, acceptance criteria, review guide).
- `apps/design-review`: two executable alternatives (A Premium Light, B Premium Hybrid) on twelve screens with the same
  synthetic data, in Persian, English and French, light and dark, desktop and mobile; schedule workspace calculates live
  with the server's engine; published owner-only at /preview/app-design/.

## [Unreleased] — Phase 6 (Business modules), staging only

### 6.1 Project controls, first step — 2026-11-27 [1405/09/06]
- Role templates follow the catalogue (ADR-031): roles a company has not edited pick up new module permissions by
  themselves (audited, Cron every 10 minutes); edited roles only get a proposal on the roles page ("add the new
  permissions" or "back to the template", with step-up and reason); module templates appear only while the module is
  entitled. `project-member` v3 sees the project schedule; new template `project-controller`.
- New module `project-controls` (migration 0018: schedules, activities, relationships): the whole schedule is saved at
  once and calculated on the server with the verified engine; cycles (D-01) and zero durations outside milestones
  (D-02) are refused with the activities involved; concurrent saves are a conflict. Not released for sale yet (OA-6.3).
- Schedule tab in the project workspace: WBS grid by indent, predecessors by code (A10, A20SS+2), early dates, float,
  critical activities, deadline check, bar chart; the module page opens a project chooser.
- Selftest 197/197 (23 new checks: template sync and proposals, schedule parity with the engine, D-01/D-02, scope,
  conflicts, entitlement).

## [Unreleased] — Phase 5 (Company & Project Workspaces), staging only

### 5.1-5.5 — 2026-11-27 [1405/09/06]
- Effective access of a member and "My access", straight from the permission engine (scopes, source role or
  exception, individual denies); explain one permission on a project; individual exceptions with scope, period,
  reason, step-up and audit.
- Module launcher from a web module registry (company entitlement AND user permission); module landing pages instead
  of empty screens; project switcher and project workspace (overview, team, project modules); project team API with
  per-project scope checks.
- Selftest 174/174 including scenarios 7 and 8, viewer = engine, deny wins, project team; Playwright suite written
  (staging run waits for the owner, OA-5.2). Plain-language Persian user manual (docs/USER_MANUAL_FA.md).

## [Unreleased] — Phase 4-A (Owner Console), staging only — closed

### 4.5 Tests and close of Phase 4-A — 2026-11-27 [1405/09/06]
- Session separation both ways in the selftest; architecture rule: the console reads no customer operational data;
  section 28 scenarios 1-6 at entitlement level. Selftest 160/160. Phase 4-A closed (ADR-030, tag `phase-4a-complete`).
- The mail log records the SMTP server's answer for every message (never the body).

### 4.4 Owner Console interface — 2026-11-27 [1405/09/06]
- `apps/console` at admin.staging: staff sign-in with mandatory two-step (set up on first sign-in), setup link page, overview,
  companies and the setup wizard, company page (subscription with preview, effective access and sources, exceptions,
  feature switches, history), catalogue editor (items, versions, status, modules and features, families, limits),
  feature switches, staff administration, activity log; fa/en/fr, RTL, light/dark.
- API: staff list, invite and new setup link by e-mail, role and status (at least one active owner), activity log, overview;
  host command for the first console owner. Plain-language guide: docs/phase4/CONSOLE_GUIDE.md.

### 4.3 Flexible modular catalogue — 2026-11-27 [1405/09/06]
- Product architecture (ADR-029, docs/strategy/PRODUCT_ARCHITECTURE.md): product families, software modules, features,
  and commercial items (plan, single module, suite, industry or custom bundle, add-on) as data the owner edits.
- Five module ids reserved as planned: inventory, manufacturing, sales, energy, analytics. Feature wildcards
  (`risk:*`), Full Suite includes released features, per-item trials, flag rules by company kind.
- Console API: catalogue (families, release state, items, versions, status), each company's subscription with
  preview and overlap report, overrides, flags. Twelve example bundles as drafts; nothing is sellable until released.

### 4.1–4.2 Console identity and companies — 2026-11-27 [1405/09/06]
- Separate Owner Console build and app at `admin.staging.pax-parmis.fr/api` (ADR-028): staff accounts apart from customer
  users, mandatory two-step sign-in from the first sign-in, own session cookie, roles viewer / operator / owner.
- Companies: list, detail, lock and reactivate with a reason (audited); company setup saga (company, subscription,
  administrator account, profile, activation, welcome e-mail) with idempotent, retryable steps.

## Phase 3 (platform foundations), staging only

### 3.9 Quality and operations — 2026-11-26 [1405/09/05]
- Structured logging (pino JSON): one file per day, mode 600, request id on every request line, no request bodies, no
  full IP, redaction of secrets and assistant prompt fields (PR-13), database errors without values, 30-day retention (D-33, ST-16).
- Security headers on every API answer: `Cache-Control: no-store`, deny-all CSP, `nosniff`, CORP (ST-11).
- Content-Security-Policy with inline-script hashes for the web app and the website (`tools/csp`).
- Automatic isolation sweep: every API route that takes a record id is called with another company's ids (PR-14, ST-01/02);
  it found one route answering 200 with an empty list instead of 404 (fixed; no data was exposed).
- Dependencies: nodemailer 7 to 10; `npm audit` for production dependencies: 0 vulnerabilities. SMTP check command.
- Restore drill on staging (ST-17): dump, restore into a temporary database, table-by-table comparison, clean-up.
- Nightly encrypted backup on the host with the owner's public key, pulled to the owner's Mac (OA-2); waits for the owner's key.
- Staging experiments (PR-15): Persian FULLTEXT and concurrent SSE (results in PHASE3_PLAN).

### 3.8 Web app — 2026-11-26 [1405/09/05]
- `apps/web` at `/app/`: sign-in (design C, ADR-026), two-step sign-in, password reset, invitations, company choice, shell,
  home, company profile, structure, projects, members and roles (step-up), approvals (inbox, my requests, decisions,
  general approval request), notifications with live count (SSE) and e-mail copies, account security; fa/en/fr, RTL,
  light/dark, mobile. Saved table views on the server. Demo company on staging; owner administrator account.
- Logo beam in the website teal, stronger outline (ADR-026). Website: Sign in button.

### 3.0–3.7 Platform foundations — 2026-11-25/26 [1405/09/04–05]
- Repository, versioned API deploys with rollback, Node 24 (3.0); tenant-scoped data layer and least-privilege database
  users (3.1); platform, subscriptions and entitlements (3.2); identity: Argon2id, TOTP, recovery codes, sessions (3.3);
  company-core and the permission engine (3.4); audit chain, outbox, job queue, numbering, notifications (3.5);
  workflow engine with authority rules and delegations (3.6); exact money arithmetic and allocation (3.7).

## Phase 2 (design) — tag `phase-2-complete`
- Design system `@pax/ui` (Option A, Emerald), website, visual identity, AI architecture decisions (ADR-013 to ADR-023).
