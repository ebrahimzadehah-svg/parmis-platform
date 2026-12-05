# AUD-009 — Enterprise integration, PAX Core and operational usability: independent review

- **Status:** Claude's response to the owner-approved proposal AUD-009 (2026-12-04), for the independent PMO. Review and
  direction only: no wholesale refactoring is started by this document. Items marked **ADR** become decisions only when
  their step is built, inside the quality gate (ADR-051/053).
- **Evidence baseline:** `main` at `47b74ca` (2026-12-05). Every "exists" below names the file that does it; docs are
  secondary.
- **Related:** AUD-007 (R&D procedure), AUD-008 (finance), ADR-009 (modular monolith), ADR-043 (enterprise platform and
  ownership matrix), ADR-047 (procedure engine), ADR-050 and ADR-064…079 (finance), ADR-037…041 (project controls).

## 1. Verdict in one page

| Proposal | Disposition | Why |
|---|---|---|
| The non-negotiable outcomes (one entry per business event, authoritative ownership, one posting mechanism, reconciliation, audit, role-based simplicity, modular licensing) | **Accepted** | They are already PAX's stated rules (ADR-043 §7–8) and are mostly enforced in code; §3 lists where they are not yet. |
| A new logical "PAX Core" layer | **Modified** | PAX is a modular monolith (ADR-009) whose kernel already holds most of the listed core services (§3.1). A new core layer would duplicate them. Instead: **harden six contracts in the existing kernel** (§5). No god service, no new distributed system. |
| One authoritative financial posting mechanism | **Accepted, partly in place** | `FinanceService.systemVoucher()` is already the single entry point for every automatic posting, idempotent on `(source_module, source_type, source_key)` (unique key `uq_fin_voucher_source`). Missing: a published contract other modules can call without depending on finance internals, and accounting rules outside code (§5.2). |
| Transaction Passport | **Accepted, P1** | Cheap: the source triple on every system voucher and the outbox event ids already form the chain. It is a read model, not a new store. |
| Integration Health Monitor | **Accepted, P1** | Outbox, inbox, retries and dead letters exist with a health view; the missing part is the UI and a safe, permissioned replay. |
| Unified task and approval inbox | **Accepted, P1** | Three inboxes exist today (workflow, finance work waiting, procedure deadlines). One read model over them, not a new workflow engine. |
| Impact Analysis before approval | **Accepted for budget/schedule (P2), deferred for cash/resources (P3)** | Change requests already apply cost to budget and days to schedule on a new baseline revision; simulating that before approval is a dry run of existing code. Cash and resource impact need procurement and contracts first. |
| Predictive management, Monte Carlo | **Deferred (P3)** | Needs history that only exists after the contracts/procurement flows run. Statistical forecasts without data would be decoration. |
| Ask PAX | **Deferred, constrained** | Per the owner's clarification in AUD-007: answers only from records the reader may see, every answer cites its records, any action needs human confirmation (ADR-019/021). Not before the passport, which is what makes answers traceable. |
| Benchmark of SAP, Oracle, Dynamics, IFS, Infor, Primavera, AACE | **Accepted with a boundary** | Pattern-level comparison in §4, primary sources only, no copying (owner's rule). Per the owner's 12-04 clarification in AUD-007, detailed competitor research is the R&D side's; Claude reviews and challenges it against the code. |

## 2. What the owner asked for, restated as acceptance tests

Simplify the interaction, never the professional depth (AUD-007, 12-04). Therefore each integration step in §6 is
accepted only with: (a) a domain test proving the rule, (b) a browser test of the role that does it, (c) a
reconciliation report that shows the two sides agree, (d) a retry/duplicate test proving nothing is booked twice.

## 3. Current state at `47b74ca`

### 3.1 Core services that already exist (reuse, do not rebuild)

| Proposed core capability | Status | Where |
|---|---|---|
| Tenant isolation | Exists | `packages/db/src/tenant-scope.ts` rewrites every query with `tenant_id`, refuses raw SQL/DDL; composite tenant foreign keys |
| Identity, permissions and scopes | Exists | `company-core/application/authz-engine.ts` (company, legal entity, org unit, operational unit, project, own; deny wins) |
| Modular licensing | Exists | `packages/shared/src/entitlements.ts` (entitlement × release flag); `manifest.entitlement` per module |
| Organization, project, portfolio master data | Exists | `company-core`; capability registry `packages/shared/src/capabilities.ts` |
| Events and integration | Exists | Transactional outbox `jobs/application/outbox.service.ts`: written in the business transaction, `schema_version`, per-consumer inbox (exactly-once handling), 10 retries, dead letter, health view |
| Workflow and approvals | Exists | `workflow/application/workflow.service.ts`: row locks, append-only hash-chained actions, no self-approval |
| Procedures, SLA, escalation | Exists | `workflow/application/procedure.service.ts` |
| Numbering | Exists | `numbering/application/numbering.service.ts` (gap-free, scoped, Jalali tokens) |
| Audit | Exists | `audit/application/audit.service.ts`: separate database, same transaction, per-tenant sequence, SHA-256 chain |
| Documents and evidence | Exists | `documents.service.ts` (owner module/type/id) |
| Notifications | Exists | `notification.service.ts` (in-app, e-mail by queued job) |
| Idempotent commands | Partial | `kernel/idempotency.ts` for any mutating call with the header; required on 2 endpoints only |
| Optimistic concurrency | Partial | `version` on all standard tables; `expectedVersion` enforced in finance, forms, staff, hse |
| Global search | Missing | ⌘K palette navigates pages/projects/units only |
| Generic import | Partial | Schedules (XER/MSP/XLSX/XML), bank CSV, clock files; no shared framework |
| Reporting service | Partial | Per-module reports; no shared report service |

### 3.2 Finance and project controls

| Capability | Status | Evidence |
|---|---|---|
| Ledger, vouchers note→draft→checked→posted/void, gap-free numbers per year, reversal only | Exists | `finance.service.ts` `step()`, `packages/domain/src/ledger.ts` |
| Immutability of posted vouchers | Exists in application | `updateVoucher` refuses; **no database-level guard** |
| Period and year close, opening, FX revaluation, fixed assets, amortization, bank reconciliation, invoices, payments with SoD, petty cash, budgets, project P&L, IR tax return draft | Exists | ADR-064…077 |
| Automatic postings (all as drafts a person posts) | Exists | treasury, invoices, petty cash, payments, depreciation, amortization, FX, project costs → `systemVoucher()` |
| Analytical dimensions | Partial | four floating detail slots `d1..d4` typed by `fin_details` (party, bank, project, unit, cost-center, employee, asset); **no typed WBS/cost-account/profit-center columns** |
| Schedule, baselines, progress, EVM (PV/EV/AC, CPI/SPI, ETC/EAC by five methods), changes, look-ahead | Exists | `project-controls`, `packages/domain/src/evm.ts` |
| Commitments | Partial | `pc_commitments` register (po/subcontract/service), not consumed by anything |
| Contracts, progress certificates, advances on certificates, retention, deductions, guarantees, variations as contract records | **Missing** | capability `contracts`/`subcontracts` = planned |
| Procurement, inventory, equipment cost allocation | **Missing** | planned |
| Payroll calculation and posting | **Missing** | HR stops at a certified, versioned payroll-input export (ADR-059/062); payroll scope awaits owner decision H-4 |
| Daily report → progress | Exists | event `site.progress.reported` → `applyReportedProgress` (locks schedule, recalculates, emits `project-controls.progress.recorded`) |
| Daily report → cost, → certificate | **Missing** | site work items carry no rates |

### 3.3 Duplications and integration gaps found (the honest list)

| # | Finding | Risk | Decision proposed |
|---|---|---|---|
| G1 | **Two actual-cost sources.** `pc_costs` (entered in project controls) is AC for EVM; finance posted lines with a project detail feed project P&L. Purchase invoices and payments do not flow back to `pc_costs`. | EVM and P&L disagree once both are used | §5.4: one rule for AC by flow, with a reconciliation report |
| G2 | **Two budget engines** (project-control cost accounts + changes; finance yearly budgets by account/project). | Two "budgets" with the same name | Keep both, **name and own them differently**: project budget (control baseline, owner: project controls) vs financial budget (fiscal plan, owner: finance). Map, never copy (§5.4) |
| G3 | Two progress writers on `pc_activities` (manual and site-driven, last write wins) | Silent overwrite | Progress source per activity (manual or measured); a manual edit over measured progress is an explicit override with reason |
| G4 | Petty cash exists as a form template and as a finance module; the form does not post | Re-entry | Retire the form template for companies with finance; keep it only as the standalone fallback (§7) |
| G5 | Finance keeps its own counters, approval state machines and work-waiting list beside numbering, workflow and the workflow inbox | Three inboxes, two numbering paths | Counters stay (legal per-year sequence); approvals stay (accounting-specific SoD); the **inbox becomes one read model** (§5.5) |
| G6 | Two period locks (project controls, finance), not linked | Progress changed after the financial period closed | §5.6 period mapping |
| G7 | Event payloads are untyped JSON; idempotency header optional on most mutating calls | Silent contract drift between modules | §5.1 typed, versioned contracts with contract tests |
| G8 | Account and detail codes on voucher lines have no foreign key (application validation only) | Integrity relies on one code path | §5.3, AUD-004 follow-up |
| G9 | Capability registry lists `hr` as planned although it ships | Wrong product map | Fix in the next registry regeneration |

## 4. Benchmarking (patterns, not products to copy)

Standards (normative) are separated from vendor patterns (one way among several). Detailed competitor research is the
R&D side's deliverable (AUD-007, owner 12-04); this section only states which pattern PAX adopts and why.

| Topic | Standard or authoritative framework | Vendor patterns observed | PAX choice |
|---|---|---|---|
| Revenue on long contracts, progress certificates | IFRS 15 (over-time recognition, input vs output methods, contract assets/liabilities); Iranian accounting standards for construction contracts for IR books | SAP results analysis; Oracle Project Billing; Dynamics project revenue recognition | Recognition is a **finance rule over certified progress**, never computed in project controls; method chosen per contract (§5.2) |
| Single source of financial truth | Double entry; IAS 1 presentation | SAP universal journal (one line-item table carrying all dimensions); Oracle subledger accounting (rules turn subledger events into journals) | Both ideas, at PAX's scale: **one journal** (`fin_voucher_lines`) with typed dimensions (§5.3) and **posting rules outside code** turning accounting events into draft vouchers (§5.2) |
| Cost and progress control | ANSI/EIA-748 EVMS guidelines; AACE International Total Cost Management framework; ISO 21502 | Primavera EPS/WBS/cost accounts; IFS project connections | Project controls owns WBS/CBS, baseline, EV and forecast; finance owns actuals; AC for EVM is read from finance by rule (§5.4) |
| Internal control, segregation of duties | COSO Internal Control framework | Role-conflict matrices in ERP GRC tools | Existing SoD rules stay per process; add a **declared SoD matrix** per company profile, tested (§5.7) |
| Integration reliability | — (engineering practice) | Transactional outbox, idempotent consumers | Already the PAX pattern; add typed contracts and replay (§5.1) |

Sources are named by their issuer (IFRS Foundation, AACE International, ISO, COSO, ANSI/EIA); text of standards is not
reproduced (owner's rule).

## 5. Target architecture: six contracts in the existing kernel

### 5.1 Typed, versioned event contracts

- Each event in `packages/shared/src/events/` as a Zod schema with `name`, `version`, owner module and payload; the
  outbox refuses an unknown name or a payload that does not parse.
- Consumers declare the versions they accept; a contract test per producer/consumer pair runs in CI.
- `Idempotency-Key` becomes required for every command that creates a business record or a posting.

**Event catalogue (target; ✅ = exists today):**

| Event | Owner | Consumers |
|---|---|---|
| `site.report.approved` ✅ | site | hr (attendance), project-controls |
| `site.progress.reported` ✅ | site | project-controls |
| `project-controls.progress.recorded` ✅ | project-controls | contracts (measured quantities) |
| `contracts.certificate.certified` | contracts | finance (revenue/receivable or cost/payable), project-controls (billed value) |
| `contracts.variation.approved` | contracts | project-controls (budget, baseline), finance (budget revision proposal) |
| `procurement.order.committed` / `.received` | procurement | project-controls (commitment, accrual), inventory |
| `finance.invoice.posted` / `finance.payment.posted` | finance | procurement/contracts (consumption), project-controls (AC) |
| `hr.payroll.certified` ✅ (export) → `hr.payroll.calculated` | hr | finance (accrual), project-controls (labour AC) |
| `inventory.issue.posted` | inventory | project-controls (material AC), finance (valuation) |
| `equipment.usage.approved` | equipment | project-controls, finance (internal recharge) |

### 5.2 Accounting events and posting rules

- Finance publishes in its public API one command: `requestPosting(AccountingEvent)` with the source triple, date,
  amounts by **role** (e.g. `contract-revenue`, `retention-receivable`, `advance-recovery`) and dimensions. It is the
  existing `systemVoucher()` behind a stable contract.
- **Posting rules** map roles to accounts per legal entity, the most specific rule wins. This already exists for project
  costs (ADR-070); it is generalised, not reinvented. Rules are versioned; a change applies to later events only.
- Corrections follow the ADR-070 fingerprint method: a changed source produces only the difference, a deleted source a
  full reversal, dated in the open period. This is what guarantees **invoice and payment never recognise the same cost
  twice**: each role is booked once by its owning event; a later document clears an interim account instead of
  re-expensing (example: piling quantities → certificate → `contract-cost` once; the subcontractor invoice clears the
  accrual; the payment clears the payable).

### 5.3 Typed dimensions on the journal

- Add typed columns on voucher lines: `project_id`, `cost_account_id` (WBS/CBS from project controls), `cost_center`,
  `party_id`, `operational_unit_id`. The four floating detail levels stay (Iranian practice, legacy parity) and are
  filled from the typed values, so nothing is entered twice.
- Composite foreign keys for account and detail codes (closes G8, extends AUD-004).
- Optional database guard against updating posted lines (trigger), subject to the host's support (owner decision if a
  host change is needed).

### 5.4 Ownership of the money numbers

| Number | Owner | Others read it |
|---|---|---|
| Accounting actuals, accruals, liabilities, cash | Finance (posted journal) | Project controls reads **AC** from posted lines by project and cost account |
| Open commitments | Procurement / contracts (until they exist: `pc_commitments`) | Project controls (EAC), finance (off-balance report) |
| Approved financial budget | Finance | Project controls compares |
| Control budget, baseline, EV, ETC/EAC, forecast | Project controls | Finance reads for project P&L and work performed not invoiced |
| Certified progress, retention, advances, deductions | Contracts | Finance books, project controls shows billed value |

Transition for G1: while procurement and contracts are absent, `pc_costs` stays the operational entry for site costs and
is posted to finance by the existing feed (ADR-070); **AC for EVM switches to posted finance lines per project when the
company has finance**, with a reconciliation report (pc_costs vs posted, by project and period) during the switch.

### 5.5 One inbox

A read model `work-items` fed by workflow tasks, procedure deadlines and module "work waiting" providers (finance has
one: `overview.service.ts`), each item carrying owner, due date, source record and a deep link. Approvals still happen in
the owning module; the inbox only gathers. This is the "My day" page the module homes already link to.

### 5.6 Period mapping

A company calendar maps operational periods (project-controls reporting periods) to fiscal periods. Closing a fiscal
period warns about unposted operational events of that period; progress edits after close create the next period's
correction, mirroring finance.

### 5.7 Segregation of duties as data

The existing rules (self-posting, requester ≠ approver ≠ payer, custodian ≠ approver, budget author ≠ approver, no
self-approval in workflow) are collected into a declared matrix per management profile, with one test per conflict and a
report of users who hold conflicting rights.

## 6. Prioritised roadmap

The tender module stays last, with the owner (standing rule). Each step goes through the ADR-051 gate.

| Priority | Step | Depends on | Size |
|---|---|---|---|
| **P0** | Typed event contracts + contract tests; required idempotency on posting commands (§5.1) | — | S |
| **P0** | `requestPosting` contract + rules by role, generalising ADR-070 (§5.2) | — | M |
| **P0** | Typed dimensions + foreign keys on voucher lines; migration back-fills from `d1..d4` (§5.3) | — | M |
| **P0** | G3 progress source per activity; G9 registry fix | — | S |
| P1 | **Contracts and progress certificates** (owner contracts and subcontracts): items, measured quantities from project controls, certificates, advances and recovery, retention, deductions, guarantees, variations → postings by role | P0 | L |
| P1 | AC for EVM from posted lines + reconciliation report (§5.4, G1) | P0 | M |
| P1 | Transaction Passport (read model over source triples and event ids) | P0 | S |
| P1 | Integration Health Monitor UI + permissioned replay of dead letters | P0 | S |
| P1 | One inbox (§5.5) | — | M |
| P2 | Procurement (request → order → receipt → invoice match → payment) on the same contracts | P1 | L |
| P2 | Impact analysis for change requests (dry run of the existing change application) | P1 | S |
| P2 | Period mapping (§5.6), SoD matrix (§5.7) | P0 | M |
| P3 | Inventory, equipment recharge, payroll calculation (after H-4) | P2 | L each |
| P3 | Predictive forecasts, Monte Carlo on schedule/cost, Ask PAX | data from P1–P2 | M |

**Migration and compatibility:** additive migrations only (new columns nullable, back-filled, then enforced); event
versions run side by side until every consumer moved; no historic voucher is rewritten.

**Acceptance per step:** the four tests of §2, plus the end-to-end scenarios the proposal lists that the step touches:
retry and duplicate event, partial failure, concurrent approval, period close, standalone-to-integrated activation,
authorization.

## 7. Standalone and progressive adoption

Already the rule (ADR-043 §8): if the target module is not licensed, the flow ends in an export or an external
integration. On activation:

1. Master data is shared already: one party, one project, one person.
2. Historical operational records stay with their owner. The newly active module **imports by reference**, not by copy:
   for example, finance books `pc_costs` through the feed with its fingerprint.
3. Ownership hand-over is explicit and one-way per record type. For example, petty cash forms stop being offered once
   finance petty cash is active (G4), and open forms finish where they started.
4. Permissions and entitlements are checked on both sides of every flow (existing rule).

## 8. Decisions genuinely needed from the owner

1. **Contracts before procurement** (P1 before P2). Recommended: this is where daily reports, project controls and
   finance meet, and it is the largest legacy gap (`INTEGRATION_MATRIX` I-13…I-18).
2. ~~**Payroll scope (H-4)**~~ **Decided by the owner on 2026-12-05:** payroll is calculated inside PAX for Iran and
   France. It reads people's positions from the shared effective-dated assignment model (ADR-087, J-0) and posts its
   accruals through the posting contract of §5.2.
3. A database-level immutability guard, if it requires a hosting change (new cost). Not needed before Production.

Everything else in this document is a routine technical decision inside the approved architecture (owner's autonomy
rule) and is documented as an ADR when built.
