# PAX QA company for the independent auditor (staging)

Status: live on staging since 2026-12-03. Owner's request of 1405/09/12. Built by `apps/api/src/demo-qa.ts`.

This page tells the independent QA and UX auditor what they may do, which accounts exist, what each one can and cannot
do, what to test and what to expect. **It contains no password.** Credentials are handed over privately by the owner.
They never go in GitHub, in an issue, in a comment or in this repository.

## 1. Rules of engagement

The auditor acts **only as an auditor**:

- **May:**
  - sign in to the QA company `qa-audit` on staging with the accounts below;
  - perform any operation the interface or the API allows those accounts. Creating, changing, approving, rejecting and closing records are all allowed;
  - report findings as GitHub issues titled `AUD-…`, or as comments on them.
- **Must not:**
  - change source code, documentation, branches or the database;
  - deploy or merge;
  - try to reach the production site (`pax-parmis.fr` without `staging`), the owner console (`admin.staging…`), or another company;
  - use automated load. The host is shared and rate-limited.
- **Issues:**
  - Put no secret, password, session token or personal data in them.
  - Describe a security weakness in general terms. Send exploitable details to the owner privately.
  - Every finding is answered in its thread with one of: Accepted, Already addressed, Alternative proposed, Deferred, Rejected (`CLAUDE.md`).

## 2. Signing in

| Step | What |
|---|---|
| 1 | Open **https://staging.pax-parmis.fr/app/** (add `?lang=en`, `?lang=fr` or `?lang=fa` to choose the language). |
| 2 | The browser asks for the **staging gate** password. User **`qa-auditor`**, password from the owner. This gate is separate from the owner's own, can be withdrawn on its own, and does not open the owner console. |
| 3 | PAX sign-in: one of the e-mail addresses below, password from the owner. |
| 4 | **Company administrator only:** PAX requires two-step sign-in for this role. At the first sign-in PAX asks to turn it on. Use *My account → Two-step sign-in → Turn on*, add the secret to an authenticator (any TOTP app or library) and keep the recovery codes PAX shows once. |

All addresses end in `@example.invalid`: no e-mail is ever delivered to them. "Forgot password" therefore cannot be
used; ask for a reset instead (section 7).

## 3. The company

**PAX QA — Atlas Industries (synthetic).** Everything in it is invented.

| Kind | Content |
|---|---|
| Legal entities | **Atlas Industries SAS (synthetic)**, France, EUR, English. **اطلس صنعت ایران (نمونه)**, Iran, IRR. |
| Departments | Engineering, Operations, HSE, Quality, Finance, Procurement. |
| Operational units | `SITE-LYS`: Lyon logistics hub, construction site, FR. `FAC-TBZ`: Tabriz pump factory, IR. |
| Projects | **QA-P1** Lyon logistics hub extension: active, French entity, on SITE-LYS. **QA-P2** Tabriz pump station rehabilitation: active, Iranian entity, title in Persian. **QA-P3** Warehouse solar roof, phase 2: planned. |
| Modules on | Core (company, members, roles, structure), approvals, forms, library, notifications, documents. Beta: health and safety (`hse-quality`), quality, site (daily reports), project controls (schedule, progress, costs), finance (general ledger). |

## 4. Accounts and permissions

The table gives each person's e-mail, the PAX role or roles and their scope, and what the person **can** and **cannot** do.

| Requested role | E-mail | PAX role (scope) | Can | Cannot |
|---|---|---|---|---|
| Company Administrator | `qa.admin@example.invalid` | Company administrator (company) | Members, roles and their scopes, structure, projects, security policy, forms and their routes, library. Approves general requests: there is no executive, so they fall back to the administrator | Enter before turning on two-step sign-in. See sensitive data classes. Use AI functions (granted separately) |
| Project Manager | `qa.pm@example.invalid` | Project manager (QA-P1, QA-P2); project controls (QA-P1) | Both projects: schedule (plans and edits on QA-P1), costs, daily reports (approve), forms (PM stage), safety and quality records (read), action items | See QA-P3. Administer members. Edit the QA-P2 schedule |
| HSE Manager | `qa.hse@example.invalid` | HSE officer (company) | Every incident and observation: classify, investigate, assign and verify actions, private cases, HSE dashboards | Quality records. Members |
| Quality Manager | `qa.quality@example.invalid` | Quality control engineer (company); library manager (company) | Nonconformities, checklists, audits, receiving inspection, quality registers. **Adopt** PAX library templates and decide on newer versions | Safety investigations. Members |
| Finance Manager | `qa.finance@example.invalid` | Chief accountant (company); finance officer (company) | The books of both legal entities: chart, details, fiscal years and periods, vouchers (write, check, post, reverse), trial balance, ledgers, statements. Project costs, finance stages of forms | Post a voucher it wrote itself (segregation of duties: a second finance person is needed, see S16). Safety or quality records of others |
| Procurement Manager | `qa.procurement@example.invalid` | Storekeeper (company) | Every project, the store stage of forms, report incidents and observations | Quality records, library. Approve purchase requests (that is the supervisor then the PM). No procurement module exists (section 8) |
| Employee | `qa.employee@example.invalid` | Project member (QA-P1) | QA-P1 only: submit general requests, fill forms (purchase request, leave…), write daily reports, report incidents, see their own reports and requests | See QA-P2 or QA-P3 (a typed address shows "not found"). Approve anything |
| Read-only Auditor | `qa.auditor@example.invalid` | Read only (company) | Read every project, structure, schedule and released modules' registers | Change anything. Members and roles, costs, forms of others, safety records. This role may be given to outsiders, so it excludes them by design |
| *(supporting)* | `qa.supervisor@example.invalid` | Site supervisor (QA-P1) | First approver of QA-P1 forms and daily reports; reports nonconformities | Decide nonconformities |

## 5. Data present after each reset

- **Approvals:**
  - "Rent a 50 t mobile crane", by the employee, approved by the administrator;
  - "Extra night shift for the slab pour", by the employee, waiting for the administrator;
  - "Approve the revised look-ahead schedule for QA-P2", by the PM, waiting for the administrator.
- **Incidents:**
  - "Unsecured ladder at the loading dock", near miss on QA-P1, reported by the employee;
  - a Persian-language injury at FAC-TBZ, reported by the HSE manager.
- **Nonconformities:**
  - "Anchor bolts of column C4 out of position", major, on QA-P1;
  - a Persian-language supplier NCR at FAC-TBZ, minor.
- **Library:** four PAX checklists (none adopted; the first adoption is a scenario), the 20 ready-made forms and the three incident procedures. A form or procedure is adopted automatically on its first use in the company (recorded in *In my company*); a newer PAX version is offered there and never applied by itself.
- **Finance:** the French entity's books set up by the finance manager (French chart, calendar year 2026, EUR) with two vouchers written but **not posted**: share capital (QA-CAP-01) and a supplier invoice for QA-P1 rebar (F-2026-118, with VAT). The Iranian entity's books are **not** set up.
- **Empty on purpose:** schedules, daily report units, forms, checklists and audits. Creating them is part of the scenarios.

## 6. Test scenarios and expected outcomes

| # | Scenario (accounts) | Expected outcome |
|---|---|---|
| S1 | Sign in with each account, in EN, FR and FA | Each lands in *PAX QA — Atlas Industries* and sees only that company. FA is right to left. Labels, dates and numbers follow the language |
| S2 | Admin's first sign-in | Blocked until two-step sign-in is on; then full administration |
| S3 | Employee opens QA-P2 by typing its address (copy the id from the PM's view) | "This project does not exist, or it is outside your access", no data; the API answers 404 |
| S4 | General request: the employee submits, the admin approves or rejects with a comment | Request moves to approved or rejected. The requester sees the decision and a notification. Nobody approves their own request |
| S5 | Incident lifecycle: employee reports → HSE classifies, investigates (root cause), assigns an action → PM or employee completes it → HSE verifies and closes | Each step is offered only to the right person. Closing waits for verified actions. The incident appears in the HSE dashboards |
| S6 | NCR lifecycle: supervisor proposes a disposition → quality approves → supervisor marks done → quality verifies, records the cause, closes | The author cannot approve or verify their own NCR. Close is blocked until the cause is recorded |
| S7 | Library: quality adopts "Concrete pour readiness"; the PM tries to adopt | Quality: adopted, a checklist template appears in Quality. PM: no adopt button; the API answers 403 |
| S8 | Checklist: quality or supervisor fills the adopted checklist on QA-P1, with one item failed and a note | The checklist fails and raises a nonconformity automatically (cross-module) |
| S9 | Purchase request (form): employee submits on QA-P1 → supervisor approves → PM approves | Route of two stages. The print view (A4) shows the signatures. A rejection returns it to the employee |
| S10 | Petty cash statement: supervisor submits → finance approves → PM approves | Finance stage is offered to the finance manager only |
| S11 | Daily report: the PM sets up a report unit on QA-P1 with the employee as reporter and the supervisor as approver; employee writes it, supervisor approves | Only the reporter writes and only the approver approves. A sent report is locked until its writer takes it back; an approved one feeds the schedule's progress and only an approver can take the approval back, with a reason |
| S12 | Schedule: the PM creates activities on QA-P1, sets a baseline, records progress | The read-only auditor sees the schedule but cannot change it. The employee sees it read-only |
| S13 | Permissions: try each "cannot" of section 4 in the interface and through the API | The interface hides or disables the action; the API answers 403 (or 404 outside the scope) |
| S14 | Members: the admin gives the employee QA-P2 as well, then removes it | The employee's project list follows at the next request. Every change is in the activity history |
| S15 | Print layouts: print a form, an incident and an NCR in each language | Readable A4. FA right to left. No interface chrome |
| S16 | Segregation of duties in the books: the finance manager tries to post the voucher it wrote; then the admin gives the procurement manager the *Accountant* role on the French entity, who writes a voucher that the finance manager checks and posts | Posting one's own voucher is refused (403). The other person's voucher is posted, numbered permanently without gaps, and never changes; a correction is a reversal |
| S17 | Iranian books: the finance manager sets up the Iranian entity's books (Iranian chart, Persian calendar, IRR) and writes a voucher in Persian | Twelve Persian periods from 1 Farvardin; dates and amounts shown in the Persian calendar and IRR; a closed period takes nothing |

## 7. Reset

Only the owner or the developer runs the reset, never the auditor. To ask for one, write to the owner or open an issue
`AUD-… QA reset requested`.

```bash
tools/deploy/api-staging.sh demo qa-reset
tools/deploy/api-staging.sh demo qa-reset --new-passwords
```

- **First form:** rebuilds the company exactly as in sections 3 to 5. Accounts keep their passwords and their two-step sign-in.
- **Second form (`--new-passwords`):** also recreates the people with new passwords, after a password change or a lock.
- **What it removes:** only the tenant `qa-audit` and, with the second form, its nine `qa.*@example.invalid` people.
- **Isolation check:** each reset ends with one. Every QA person must be a member of `qa-audit` only, and the tenant must be a sandbox; otherwise the reset fails.
- **Releases do not reset it.**
- **Re-checking the accounts:** run `PAX_QA_TENANT_TEST=1 npx playwright test -c tests/e2e qa-tenant` (it starts with a reset). It verifies each account's sign-in through the auditor's own staging gate, its project list and its key permissions, the three languages, and that the gate does not open the owner console.

## 8. Known limitations

- **Finance:** the general ledger is in beta on staging (since 2026-12-03). Only one finance person exists: posting needs a second one, whom the administrator appoints (S16). No sales, purchasing, payroll or bank import yet: step F-1 is the general ledger only.
- **Procurement:** no procurement module yet. Purchasing runs through the purchase request form and approvals.
- **No HR officer** in this company: forms with an HR stage (leave, salary advance, clearance) wait at that stage.
- **Read-only:** this role never shows safety records, forms of others, costs or member administration. That is by design, because it may be given to outsiders.
- **E-mail:** none is delivered to `@example.invalid`. Notifications are visible in the app.
- **Staging only:**
  - the shared host limits bursts (sign-in steps 30 per minute per address);
  - a refused burst can occasionally hang a save (tracked as DEF-021);
  - a new release restarts the API for a few seconds.
- **AI features** are off.
- **Tender module** not built yet (planned last).
