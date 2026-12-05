# Job architecture, recruitment and performance profiles — design (answer to AUD-006 HR-REC-01, HR-REC-02, HR-PM-02, LIB-KPI-01, LIB-JOB-02)

- **Status:** design, proposed 2026-12-05. The owner approved the functional direction on 2026-12-04 (AUD-006): job
  catalogue → library responsibilities and requirements → advertisement → structured interview → hiring → onboarding →
  KPI/OKR evaluation, **adaptable throughout employment**. Nothing here authorises paid services, live publication or
  Production. It becomes ADRs step by step, inside the ADR-051 gate.
- **Evidence baseline:** `main` at `5dda94a`.

## 1. What exists today (reuse, do not duplicate)

| Need | Exists | Where |
|---|---|---|
| Person and employment | Partial: one employee record with `position` as free text, `manager_user_id`, hire/end date, status | `staff/migrations/0071_staff_employees.ts` |
| Reusable, versioned, recallable templates with adoption into a module's own records | Yes (forms, checklists, procedures) | ADR-054, `library` + `LibraryTarget` |
| A planned KPI category | Reserved, not built | `packages/shared/src/library.ts` `kpi-template` |
| Structured forms with approval routes | Yes | `forms` (ADR-042), `workflow` |
| Procedures with deadlines and escalation | Yes | `workflow/procedure.service.ts` (ADR-047) |
| Effective-dated records | No shared pattern yet | — |

The real gap is the **job master**. Today a job is a string on the employee. Everything the auditor and the owner
describe (positions, assignments, responsibilities, KPI profiles, recruitment) hangs on it.

## 2. Four separate things (the owner's mandatory requirement)

| Concept | What it is | Owner | Changes how |
|---|---|---|---|
| **Job** (job profile) | A reusable definition: stable id, readable code (`JOB-PC-001`), title in fa/en/fr, family, level, responsibilities, requirements, competencies; optional ISCO/ESCO mapping | Company core (local master); Library (templates it may be adopted from) | New **version**; a Library update never changes it by itself (ADR-054 rule) |
| **Position** | A seat in the organisation: legal entity, org unit, optional project or site, the job (and its version) it is based on, headcount, cost centre | Company core | Effective-dated |
| **Assignment** | A person holding a position (or an acting or temporary duty) from a date to a date, with allocation % and manager | HR (staff) | Effective-dated rows, never overwritten; overlapping assignments allowed, with explicit allocation |
| **Individual responsibility set** | The responsibilities, competencies, training and KPIs that apply to *this* assignment: inherited from the job version plus local additions and removals, each with reason and approval | HR | Effective-dated; a role-wide change is a proposal with an impact preview, adopted explicitly per assignment |

None of these is an application role (RBAC) or a regulated work authorisation: those stay in company-core roles and in
HSE qualifications (HR-LC-01).

**Effective dating** is one shared pattern: `valid_from`, `valid_to`, `superseded_by` and `state` (draft, approved,
effective, ended, superseded), plus an "as of" reader that rebuilds the whole picture on any date. The owner's
acceptance case (promotion on July 1, a temporary duty in August, history reopened on June 30 and July 1) is the
domain test of that reader.

## 3. Library: no new parallel library, few new categories

Proliferating categories is the risk the auditor named. The proposal is **three** typed categories on the existing
Library contract, each adopted into its owner module like checklists and forms are today:

1. `job-profile@1`: job, responsibilities, requirements and competency references. Adopted into company core.
2. `kpi-template@1` (already reserved): metric definition only, with code, unit, direction, numerator and
   denominator over **typed source facts**, aggregation window, missing and zero-denominator policy, and version.
   **No targets or weights**: those live in the adopted profile or assignment (auditor's rule). No executable formulas;
   a formula is a typed expression tree validated by the domain, with a sample preview.
3. `assessment-kit@1`: interview questions, practical exercises, anchored rubrics and scorecard layout. Adopted into
   HR recruitment. Confidential answer keys are kept apart from the public projection.

A responsibility or requirement is a **component inside** `job-profile`, referenced by stable id, so one component is
reused across many jobs without copying.

## 4. Recruitment (after the job master)

- **Requisition** (approved, versioned): position, openings, estimated employer cost as a planning commitment (not a
  ledger entry; finance reads it optionally).
- **Advertisement:** a projection of the job version's public fields. Publication is **blocked** when a mandatory
  requirement has no planned assessment. Manual publication first (copy, web, PDF); no job-board connector without
  approval.
- **Candidate** is separate from **application**. Openings are reserved atomically (a row lock, as in finance
  numbering), so two concurrent offers cannot overfill.
- **Structured interview:** a frozen kit version per cohort; independent scorecards hidden from peers until the
  debrief; an unassessed required criterion keeps the scorecard *incomplete* (never 0, never silently reweighted).
- **Human decision with reason** (no automated ranking or rejection).
- Offer versions; an accepted offer creates a **pending HR hand-off** exactly once (idempotent), never directly an
  active employee or a payroll record.
- **Retention per purpose and country**, validated for France and Iran separately; no universal default.

The auditor's reference values become domain tests unchanged:
- scorecard 40/30/20/10 with ratings 4/3/5/4 gives 78/100;
- weights 35/25/20/10/10 with ratings 4/3/5/4/4 gives 79/100;
- time-to-fill 30 days and time-to-hire 20 days;
- offer acceptance 3 of 4 = 75%;
- cost per hire EUR 1,000.

## 5. Performance profiles (HR-PM-02)

- A profile = KPI templates + per-assignment targets, weights and scoring curve (e.g. linear capped: 90/95 → 94.74,
  × 30% = 28.42 points), plus OKRs and competencies kept apart.
- **Facts come from their owner modules through public APIs**; HR never writes into them. With a module absent, a
  manual or verified import is allowed, clearly labelled.
- Mid-cycle changes: evaluation by assignment segment. Each segment is kept with its own profile version. An overall
  result is a human-approved synthesis, never a silent proration. A closed version-1 score stays reproducible.
- **Guards:** no incident-count-reduction incentives (HSE ethics); no protected leave or medical data; no interview
  scores carried into appraisal.

## 6. Phases (respecting the owner's sequence)

The owner has set payroll (Iran and France) as current HR work in the finance and HR session. The job master is a
**shared foundation** that payroll also needs: grade, position and assignment dates drive pay. So:

| Phase | Content | Depends on |
|---|---|---|
| **J-0** | Job master, positions, effective-dated assignments, "as of" reader; migration from `stf_employees.position` (free text kept as a legacy label) | — (agreed with the payroll work so both use one assignment model) |
| J-1 | `job-profile@1` Library category + responsibility sets per assignment + role-wide change with impact preview | J-0 |
| J-2 | `kpi-template@1` + performance profiles and evaluation cycles | J-1 |
| J-3 | Requisition, advertisement, candidates, assessment kits, offer, hand-off to onboarding | J-1 |
| Later | External job boards, e-signature, calendar connectors (each needs cost and privacy approval) | J-3 |

Rejected or deferred: automated AI selection, emotion or biometric inference, and a public candidate portal before a
separate threat model and legal review.

## 7. Acceptance per phase

Each phase has:
- domain tests with the auditor's reference values;
- browser tests in fa/en/fr, RTL, keyboard and mobile;
- an "as of" reproduction test (June 30 / July 1);
- concurrency tests (overfill, duplicate hand-off);
- permission tests (an interviewer cannot see peer drafts, salary or private accommodations);
- mutation checks.
