# The procedure contract (`procedure@1`) and its BPMN subset

Status: in force since 2026-12-03 (Library stages C-3 and C-3b). It answers the auditor's C-3 advisory in AUD-001.

This page says, in PAX's own words, what a PAX procedure can express, how that relates to the vocabulary of the BPMN 2.0.2 standard, and what it deliberately does not support. It quotes no text of the standard; BPMN terms are used as names only.

## 1. Shape

A procedure version is a graph of **steps** (nodes) and **transitions** (edges), stored as data (`procedure@1` = `{ procKey, graph }`). It holds no code. The engine (`packages/domain/src/procedure.ts`) checks it before publication and moves each run along it.

## 2. What PAX steps correspond to

| PAX step kind | Done by | Closest BPMN notion | Notes |
|---|---|---|---|
| `start`, `end` | engine | start event, end event | Exactly one start; every path reaches an end |
| `task`, `data`, `investigation`, `document`, `closure` | a person | user task | Different kinds only change the guidance and what the step requires (fields, deliverables, files) |
| `approval`, `verification` | a person | user task with an outcome | `completion`: one of the people or all of them. An approval can send the run back (`return`) or reject it (`reject`) |
| `external-report` | a person | user task | PAX only prepares the report; a person submits it outside PAX |
| `decision` | engine | exclusive gateway | Outgoing transitions carry conditions on the run's data |
| `parallel`, `join` | engine | parallel gateway (split and merge) | Every parallel split has its join |
| `notify`, `escalate` | engine | message/escalation-like events | Notices to roles or to the run's people |
| step `condition` | engine | conditional flow | A step whose condition does not hold is skipped |
| step `deadline` and its ladder | engine | timer boundary events | Reminder, warning, breach and escalation at shares of the time or after the deadline, on the company's calendar |
| transition `kind: 'return'` | person | loop back | Bounded by the step's `maxRounds` |

## 3. Who does a step

`responsible` names **roles** (`role:<key>`, resolved in the record's scope at each step) or **people named in the run** (`field:<key>`).

Reusable library content never names one company's person (`user:<id>`); such content is refused (`company-person`). Permissions are checked again at every action, so a revoked role stops acting at once. The people stored when a step started are a record of who was asked; asking for more time on a step also needs the role now (DEF-036, selftest check).

## 4. Not supported (refused or not expressible)

The following are **not** part of `procedure@1`:
- inclusive gateways (OR merge);
- event-based gateways;
- compensation;
- sub-processes and call activities;
- message flows between pools;
- data objects as BPMN elements;
- multi-instance markers (other than "all of the people" on an approval);
- transactions.

A graph with a transition to a step that does not exist, a second start, an unreachable step, a dead end, an unbalanced parallel/join, or a missing mandatory control **fails validation** (unit tests and selftest).

## 5. Versions, runs and taking a newer version

- **Pinned runs.** A run keeps the version it started with (`version_id`) until it ends. There is **no live migration** of running instances: a newer version applies to runs started after it.
- **Provenance.** Each adoption or update records the PAX version, its content hash, the engine revision it became (`engine_ref`) and the actor (audit: `library.adopted`, `library.adopted-on-first-use`, `library.update-taken`).
- **Preview before taking (C-3b).** The Library Manager sees the steps that are added, changed and removed, and the company roles the new version needs that do not exist.
- **Refusal when roles are missing.** With a role missing, the version is not taken: no revision, no notice, no audit entry. Once nothing is missing, taking it writes exactly one revision and one audit entry. Taking the same version again changes nothing.

## 6. Not done yet

- A **binding snapshot per revision**: which company role answered each symbolic role when the version was taken. Today this is recorded **per run**. When a step of a run starts, the people its roles resolved to in the record's scope are stored with that step (`wf_stage_assignees`), and a step's history shows who acted. A snapshot at revision level would add the role-to-role mapping at activation, which matters only once companies can rename or map roles.
- The browser variant of a run whose approver loses the role mid-run. The server check exists (DEF-036): a person whose role is taken away cannot ask for more time, and gets the right back with the role. The page shows the button from the same rights.

Both are tracked under C-3b in `docs/strategy/PAX_LIBRARY_ARCHITECTURE.md`.
