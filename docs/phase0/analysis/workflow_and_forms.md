# Workflow / approval engine, forms and daily-report approval — legacy logic (draft)

Status: static code reading. The only thing executed was the proposed scenario of section 10, in a JavaScriptCore shell against the cited source lines with stubs (no browser, no server, no legacy data).
References: `07:N` = `baseline/src/07-app.js` line N, `08:N` = `baseline/src/08-fix.js`, `10:N` = `baseline/src/10-parmis-pay.js`, `sNN:N` = `baseline/src/NN-script-*.js`.
"Active" = last definition in load order (`docs/phase0/function_map.json`). Roles and permissions are in `PERMISSION_MATRIX.md`; this file covers approval authority only.

**Three findings that change how everything below must be read**

1. **Owner-only mode is ON.** `var WF_OWN_ONLY = true` (08:1862). Every active step of every newly resolved route is replaced by one group "application owner" (`acl.ownerIds`), mode `one` (08:1869-1878); the owner may act on any step of any submission (08:1881-1885); the owner's own submissions are auto-approved at submit and by a sweep at start-up (08:1887-1914). Templates, roles and thresholds still decide which steps are *skipped*, but not who approves.
2. **Sub-contract payment conditions are dead.** `wfCondOk = wfxCondOk` (07:32193) discards the wrapper that implemented `sc` / `nsc` / `scA` (07:28576); `wfxCondOk` has no such cases and returns `true` (07:32172). The default payment route (07:28577-28582) therefore runs all five steps for every payment. The designer still prints the condition text (07:32187-32189). `function_map.json` does not list this assignment.
3. **Three form types are not on the engine.** `ks` (08:4870), `cpr` (s17:32) and `sp` (s21:40) are added after the registration loop (07:32886-32891), so `fmeTy` returns `''` (07:32859) and they keep the legacy per-form chain.

Layers (all live): `fm` 07:6815 (forms, legacy chain) → `mg` 07:9578 (site management steps) → `ctr` 07:9852 (legacy management approval) → `rs` 07:10611 (fixed site → head office routes) → `wfa` 07:23211 (pin chain, cancel instead of delete, separation of duties) → `wf` 07:23328 (engine) → `wf2` 07:23632 (inbox, table designer, roles, delegation) → `p2p` 07:23786 → `wfmga` 07:24160 → `wfx` 07:32127 (flowchart designer, replaces resolver) → `fme` 07:32849 (forms on the engine) → 08:1860 (owner-only) → 10:150-200 (payment chain additions).

## 1. Engine data model

| Record | Path | Written by | Fields |
|---|---|---|---|
| Template | `wfd/<type>` (one doc per type) | admin, whole-doc read-modify-write without transaction (07:23741-23744) | `type`, `cur` (active version no.), `vers[]`, `draft`, `at` |
| Version (in `vers[]`) | same doc | `wfd.pub` 07:23746-23750, `wfx.pub` 07:32622-32628 | `v`, `at`, `by`, `note`, `steps[]`, `th{A,B}`, `merge`, `same`, `flow[]` (designer tree, 07:32610) |
| Draft | same doc | `wfd.save` 07:23745, `wfx.save` 07:32611-32621 | as a version, without `v`; removed on publish |
| Submission | `u/<requester>/wfs/<sid>` | `wfSubmit` 07:23532-23544 | `id`, `type`, `ref`, `rk`, `round`, `ver`, `merge`, `same`, `th`, `steps[]` (resolved route), `sig`, `amt` (IRR), `am0`, `cur`, `pid`, `no`, `ti`, `at`; `by` added in memory from the path (07:23393) |
| Action | `u/<actor>/wfa/<aid>` | `wfAct` 07:23545-23560 | `id`, `sid`, `sb` (requester), `rd` (round), `st` (step id), `a`, `note`, `at`, `sig` (copy of `sub.sig`), `ob` (principal when delegated), `auto` (08:1892) |
| Delegation | `u/<principal>/wfg/<id>` | `wf.dladd` 07:23677-23682 | `id` (`g`+time), `to`, `d1`, `d2` (ISO dates), `types` (`'*'` or list), `note`, `at`, `off` (cancel time, 07:23683) |
| Role members | `acl/v1`.`wfr[<pid> or '_c'][<role>] = [uid]` | `wfr.add` 07:23771 (`saveAcl`) | company-wide `_c` and per project |

- `sid = wfSafe(type~rk~r<round>)` (07:23540). Action ids: `sid~<step>` for approve/return/reject (one doc per actor and step, overwritten on a changed decision, 07:23556), `sid~wd`, `sid~c<time>` for comments, `sid~<step>~ovr` (07:23547-23549).
- Template step: `id`, `n`, `ap[]`, `mode` (`one` any one person / `all` every group / `min` at least `min` distinct people), `min`, `days`, `cond`, `esc` (role), `sr` (skip if requester holds the role), `k` (`rv` review, `nt` notify, `fch` unit approvers; absent = approve), `par`, `note` (07:23686, 07:32264-32276).
- Approver `ap[]` item: `{r: role}` (WF_ROLES 07:23347-23352 plus `fm` 07:28575 and dynamic `@own` 10:181-197), `{u: uid}`, `{m:'mgr'}` requester's direct manager, `{m:'umr', q: roleKey}` organisational role limited to people whose unit scope covers `v.pid` (07:32197-32204).
- Condition `cond` (07:32159-32174): `{f:'amt', op: ge|gt|lt|le, th:'A'|'B'}` or `{..., v: number}`; `fx`; `pid` in/nin; `kind` office/prj; `reqr` (requester has workflow role `w:<r>` or organisational role `u:<r>`, 07:32153-32158); `ff` (a form field); `ctrCeo` (project setting, 07:9865); combinators `{all:[...]}`, `{not: c}`. A threshold band that is not set (`th.A` empty) makes the condition true (07:32165). `th.B >= th.A` is enforced at publish (07:23738, 07:32607).
- Parallel vs sequential: steps are strictly sequential; "parallel" exists only inside one step as several groups with mode `all` or `min` (07:23507-23509). The flowchart's if/else tree is flattened to linear steps with combined conditions (`wfxCompile` 07:32264-32276).
- Versioning: publish appends `max(v)+1` and sets `cur`; `wfDef(type, v)` returns the published version or the built-in default `WF_DEF0` as `v:0` with `merge:true, same:true` (07:23411-23419). "Immutable" is a convention: all versions sit in one client-writable document.

## 2. Route resolution (at submission)

Active chain: `wfResolve` 07:23445 → 08:1869 wrapper → `wfResolveDef` 07:32209-32234.

1. `v = {type} + SJ.val(doc)`; `_req` = requester (07:23536, 07:32211).
2. Per template step: condition false → `skip`. Groups are resolved per `ap` item and the requester is removed from every group (07:32221-32222).
3. `sr`: if the step is active and any group contained the requester, the step is skipped with `sr:1` (07:32225). If that leaves no active step, the first `sr` step is revived and sent to the admins (07:32230).
4. `nt` steps are stored `skip:true` with `nt:1/0`; nobody is waited for (07:32223).
5. `fch` step expands to one sequential step per person from `wfxFch` = the unit's configured chain for that form type without the requester, plus site supervisor and project manager inserted before the first head-office person (07:32869-32873, 07:9600-9601); none configured → one step for the admins (07:32216).
6. Empty group → all admins except the requester, flag `fb`. Still empty → non-money: the requester himself with `self:1`; money: error, submission refused (07:32231). No active step → error (07:32232).
7. Owner-only override (finding 1) then replaces `g` and `mode` on every non-`nt` step, sets `own:1`, sets `self:1` when the requester is an owner, and clears the "no approver other than requester" error (08:1872-1876).

Role members, `wfRoleUsers(role, pid)` (07:23422-23432): project list → company list → `adm` = owners + admins → for `pm`/`sup`, the site-management setting **only if that project is the open one** → people whose access-list `job` matches → `ceo` = owners → empty.

Pinned in the submission: template version number, `merge`, `same`, `th`, the full resolved `steps` (people per group, skips), `sig`, amounts (07:23541). Re-evaluated on every read: delegations (07:23475), admin status for skip-step (07:23501), owner status (08:1883), the subject's current signature and existence (07:23492), deadlines against the clock (07:23511-23513). There is no "same person" de-duplication at resolution time; it is handled when deriving status (`merge`, `same`).

## 3. Status derivation

`wfState(sub)` 07:23487-23519, over `wfActsOf(sub)` = actions with the same `sid`, `sb == sub.by` and `rd == sub.round` (07:23486):

1. A `wd` action by the requester → `wd` (07:23490).
2. If the subject is loaded: deleted → `gone`; `SJ.sig(doc) != sub.sig` → `chg` (07:23492). Subjects of a project that is not open return `undefined`, so the check is skipped (e.g. 07:23918).
3. Steps in order; skipped steps pass. In a step: a `ret` or `rej` by a valid actor ends the round (07:23499-23500); else an `ovr` by a current admin passes the step (07:23501-23502); else valid `ok` actions are collected. With `merge` (default), an `ok` given on an earlier step by someone who is also valid here counts (07:23504). With `same === false`, people who approved an earlier step are removed (07:23505). Done: `all` = every group index has an approval, `min` = distinct approvers ≥ `min`, `one` = any (07:23507-23509).
4. First unfinished step → `sub` with `step`, `since`, `due`, `late` (07:23510-23513); all finished → `ok`.

Validity of an actor, `wfMayAct` (07:23471-23477 + 08:1881): the requester only if the group is flagged `self`; a member of the pinned group; a delegate of a member; under owner-only, any owner. An approval is attributed to the first matching group only (07:23498).

| Topic | Behaviour |
|---|---|
| Rounds | `wfSubmit` refuses while the last round is `sub` or `ok`; otherwise `round = last+1` and a new `sid` (07:23537-23540). The latest round per `type|rk` is the one with the highest `round` across all users (07:23382-23388). |
| Return | reason required (07:23552); requester edits and resubmits (07:23597-23598). |
| Reject | reason and confirmation (07:23552, 07:23626); the UI hides resubmit (07:23598), but `wfSubmit` itself does not refuse a new round after `rej`. |
| Withdraw | requester only, before the first approval (07:23547). |
| Admin skip | admin, reason required, not on own money request (07:23549). |
| Changed after submit | `chg`; earlier approvals void; resubmit (07:23597). |
| Final approval | the approving client runs `wfApply` → `SJ.onOk` once, guarded by `doc.wfDone == sid` (07:23558, 07:23562). If the project is not open the effect is deferred to the next `openProject` by any writer (07:23564-23567, 07:23782). |
| Deadlines | `days` working days, Friday is the only non-working day, no holiday calendar (07:23480). `late` is display only. |
| Escalation | `esc` role only lists overdue items in a "follow-up" tab (07:23639, 07:33081); nothing is reassigned. |
| Notifications | in-app only: inbox counts (07:23640, 07:33042-33050), `nt` steps listed under "for information" (07:32247-32251). No e-mail/SMS/push code found in 07/08. |

## 4. Delegation

- A principal names one delegate, a date range and request types (07:23677-23682); cancel sets `off` (07:23683).
- Valid when `d1 <= UTC date of the action's at <= d2`, type matches, and not `off` (07:23465-23469). The approval is shown as "instead of" the principal (07:23585).
- Limits: a delegate can never approve his own request (07:23473); no re-delegation; no limit by amount, project or step; a principal may have several overlapping delegates; `'*'` is stored when all types existing at creation time were ticked (07:23681), so it also covers types added later.
- Cancelling (`off`) invalidates the delegate's **past** approvals too, because `off` is not compared with the action time (07:23467).
- Delegation applies to the engine only, not to legacy form chains, daily reports or fixed routes.

## 5. Request types and subjects

| Type | Money | Subject and `rk` | Default route `WF_DEF0` | On final approval |
|---|---|---|---|---|
| `pr` purchase request | yes | form `pr`, `rk` = form key; `sig` = rev, amount, currency, cost centre, items (07:23865-23872) | supervisor → PM → project control + finance (`all`, ≥A, esc PM) → CEO (≥B) (07:23355-23360) | no `onOk`; form status = engine status (07:23877); "create purchase order" becomes available (07:23907) |
| `po` purchase order | yes | `pid~id` (07:23916-23920) | PM → HQ finance → CEO (≥B) (07:23361-23364) | creates or updates the commitment (type `po`, amount, FX), links `o.cmt`, sets `o.rel`, `o.wfDone`, saves (07:23925-23931) |
| `pay` payment request | yes | `pid~id`; `sig` = amount, currency, payee, invoice, commitment (+ sales invoice no. 07:28584); amount raised to the whole obligation (10:161-171) | commitment owner `@own` (10:181-186) → finance officer → finance manager → PM → HQ finance → CEO (07:28577-28582; conditions dead, finding 2) | sets `q.apr`, `q.wfDone` (07:24070); payment-order number issued (10:668-678). The cost row is created only by "register payment", which requires state `apr` and a payer other than the requester unless admin (07:24097-24108) |
| `mex` invoice match exception | yes | `pid~invoiceId`; `sig` includes the differences (07:24026-24030) | PM → HQ finance (07:23369-23371) | no `onOk`; `invSt` treats `ok` as "exception accepted", invoice becomes payable (07:24025) |
| `mga` management approval before sending to employer | no | `pid~k~id`, `k` = `chg` change request, `cs` claim, `st` statement (07:9898, 07:11059) | PM (`sr`) → CEO (`sr`, cond `ctrCeo`) (07:24168-24170) | no `onOk`; `mgaState` returns `ok`, which unlocks the send-to-employer UI (07:24188-24197) |
| `fm_<tp>` every approvable form except `pr` | `ad`, `pc`, `mr`, `pq`, `pd` only (07:32858) | form key; `sig = 'r'+rev` (07:32876-32884) | one `fch` block (07:32889) | no `onOk`; see section 6 for what reads approved forms |
| `pbrk` salary structure | no (`noAmt`) | person key; `sig` = proposal id (07:33307-33321) | HQ finance (07:33308) | `brkApply` writes the structure into the personnel file (07:33321); retried on load (07:33336-33343) |
| `prq` RFQ result / supplier choice | yes | `pid:item`; `sig` = hash of the evaluation (07:33886-33897, 08:8722) | PM → CEO (≥B) (07:33891) | records the winner (or lot award), `wfDone`, date, log, saves (07:33900, 08:8728) |

`tst` is filtered out of listings (07:32321, 07:33046) but no registration was found (not verified). Name clash: workflow type `prq` is the RFQ result, while `prqL()` / `prqState` are payment requests (type `pay`).
`money` matters in three places: no self-approval fallback at resolution (07:32231), no admin skip of one's own request (07:23549), and legacy separation of duties (`SOD_MONEY` 07:23280).

## 6. Forms

Stored at `u/<author>/frm/<id>`; legacy approvals `u/<approver>/fap/<author~id~step>`; employer responses and several side registers `u/<user>/frs/...` (07:6816-6820, 07:6889-6896). Form record: `id, pid, tp, st (draft|sub), rev, no, f{fields}, r{row tables}, dc, sg/sgN (paper signatories), sent{date,how,ref}, arc{no,files}, subAt, ch[], chAt, wfe, cx{at,by,note}` (07:7020, 07:7190, 07:23257, 07:23274).

| Code | Form | Group | No. code | Notes | Engine type |
|---|---|---|---|---|---|
| lv | leave | int | LV | req person, type, from | fm_lv |
| ms | mission order | int | MS | advance field `adv` | fm_ms |
| mr | mission report and expenses | int | MR | expense rows need scan or receipt no. (07:7183) | fm_mr (money) |
| ot | overtime permit | int | OT | hours | fm_ot |
| ad | salary advance | int | AD | amount > 0 | fm_ad (money) |
| pn | penalty / deduction | int | PN | | fm_pn |
| pc | petty-cash expense statement | int | PC | rows total > 0 (07:7182) | fm_pc (money) |
| pr | purchase request | int | PR | estimated amount > 0 (07:23886) | `pr` |
| sw | shift swap | int | SW | | fm_sw |
| st | settlement sheet | int | ST | | fm_st |
| pq | petty-cash top-up request (07:9220) | int | PQ | | fm_pq (money) |
| pk | petty-cash documents dispatch (07:9222) | int | PK | `ap:false` | none (no approval) |
| hi | hiring request (07:10626) | int | HI | confidential proposed wage on approval (07:32960-32967) | fm_hi |
| ec | employment contract (07:10629) | int | EC | | fm_ec |
| trd | manual attendance entry (07:16668) | int | TD | | fm_trd |
| pd | petty-cash return to HQ (07:26084) | int | PD | | fm_pd (money) |
| ks | work-time deduction (08:4870) | int | KS | | **legacy chain** |
| tr | transmittal | cli | TR | due 7 days, needs document rows | fm_tr |
| ir | inspection request | cli | IR | due 2 | fm_ir |
| rf | RFI | cli | RF | due 7 | fm_rf |
| ma | material approval | cli | MA | due 7 | fm_ma |
| mt | method statement | cli | MT | due 7 | fm_mt |
| mn | minutes | cli | MN | `ap:false`, attendees required (07:7184) | none |
| si | site instruction (incoming) | cli | SI | `inc:1` | none |
| nc | NCR | cli | NC | due 7 | fm_nc |
| pl | punch list | cli | PL | due 7 | fm_pl |
| pa | provisional acceptance request | cli | PA | due 10 | fm_pa |
| cpr | progress report to employer (s17:32) | cli | RP | | **legacy chain** (own wrappers not verified) |
| sp | schedule submission (s21:40) | cli | SP | due 21 | **legacy chain** (own wrappers not verified) |

Definitions 07:6825-6878. `fmNeedAp = ap !== false && !inc` (07:6887).

**Numbering.** Assigned at first submit (07:7190). Active `fmNo` (08:7642-7646): `<Jalali year>-<project code>-<company code>-<discipline, default GN>-<type code>-<4 digits>`, the sequence being max + 1 over **all loaded forms of that type, without a project filter and without an atomic claim**. Minutes instead claim an official secretariat number atomically (07:30999-31004). Editing a submitted form keeps its number (07:7033).

**Legacy chain (before `fme`, still used by old in-flight forms and by ks/cpr/sp).**
- Config per project: `fmCfg().chain[tp] = [uid,...]` in order (07:6885, 07:6897); empty chain = any admin approves (07:6902, 07:7198).
- Site management (07:9588-9601): for types in `mgCfg().tp` (default `pq, pc, pr, ad` + `hi, ec, st` 07:10635-10636) the supervisor then the project manager are inserted before the first person whose access `job` is `hq` or `ceo`; the author is dropped from his own chain (07:6899, 07:9600).
- The chain is pinned on the form at submit as `f.ch` (07:23269-23277, 07:6901).
- Status `fmStatus` (07:6903-6916): approvals with the form's `rev` and `ch[a.step] == a.by`, in time order; a `ret` returns it; `step` counts consecutive approvals; then internal forms are `ok`, employer forms go `ok → sent → late | rev (code 3) | cl`.
- Separation of duties (07:23280-23291): own money form (`pr, ad, pc, mr`) cannot be approved by its author; other own forms need a reason.
- Delete becomes "cancel with reason" once the form has any trace (07:23237-23261).

**On the engine (`fme`).** Submit resolves the route first, sets `f.wfe = 1`, `f.ch = ['__wf__']`, saves, then `wfSubmit` (07:32897-32913). `fmStatus` maps engine states: `none/gone → sub`, `ret/wd/chg → ret`, `rej → rj`, `ok → ok` and then the employer cycle (07:32920-32940). Approve/return/reject inside the form call `wfAct` (07:32944-32953). The unit chain and the site-management tick are edited in the `fch` panel of the designer and written straight to the project config (`fmCfg().chain[tp]`, `mgCfg().tp`), unversioned, effective for later submissions of that unit (07:32488-32504); the default `fch` block reads them at submit. The `kind:'fm'` branch of `wfx.save` (07:32613-32618) looks unreachable, since `wfxProcs` only yields `wf` and `fx` entries (07:32319-32324).

**What approval feeds.** `fmApproved(tp)` (07:6934): leave, mission, overtime, advance, penalty into attendance and payroll inputs (07:6935-6944); petty cash and mission expenses into project costs through an admin action (07:7009-7016); late employer responses into the delay claim (07:6945-6950).

**Correspondence registry.** Minutes and incoming site instructions are auto-registered as letter records `lfm<formId>` (07:30974, 07:31005-31019). Every other numbered form is registered in its own category series when its trigger is met: on submit (default), after final approval, or when sent to the employer (08:6791-6830, 08:6872-6895, 08:6977-6996); the number is claimed atomically (`ltxClaim`). A transmittal marked as sent moves its documents to "issued for employer review" (08:740-748).

## 7. Daily report

- **Units.** Phase × discipline: phases `O` office, `G` permits, `E` engineering, `P` procurement, `C` construction (07:4539); ten disciplines (07:4541). A unit key `PH.DC` exists when the WBS has activities tagged that way; `O.GN` always exists (07:4744-4753).
- **Who.** Reporter = `acl.people[uid].rp` contains the unit; approver = `.ap` contains the unit or `*`; admins (owner, or share-editor who is not field-only) may do both (07:4766, 07:4776-4778, 07:7495, 07:7535-7542). A person who is only reporter/approver sees nothing but the report page (07:7486-7492).
- **Records.** Report `u/<author>/rep/<pid_date_unit[_n]>` with `st (draft|sent)`, `rev` (+1 on every send), `sentAt`, sections `wk, ind, eq, dv, dk, dn, pk, stp, ofc, img` (07:5165-5167, 07:5228, 07:26806-26810). Approval `u/<approver>/apr/<author~key>`: `pid, k, au, rev, u, st (ok|ret), note, at, by` — one doc per approver and report, overwritten (07:5081-5086).
- **States** `none, draft, sent, ok, ret` (07:4566). `drStatus` (07:4797-4803): among approvals with the report's current `rev` from a currently valid approver, the latest `at` wins. Head-office personal reports also accept the direct manager (08:5328-5336).
- **Rules.** Return needs a reason; own report cannot be approved unless admin (07:5339-5345). An approved report is read-only (07:5164). Correction after approval = the approver "cancels approval and returns" (07:5477, 07:5500-5501), the author edits and resends (new `rev`). The owner, as approver, may edit a sent/returned report in the author's path; this bumps `rev`, keeps `sent`, and records `aed` (07:26947-26957). Date change only before approval (07:26846-26875). Delete: author, not approved, not locked (07:26904, 07:26915-26925).
- **Period lock.** `P.lock.date` blocks approve, return, save, delete and create for dates up to it (07:8479-8485).
- **What approval triggers** (`drApply` 07:4831-4918, recomputed from all approved reports in date order): executed quantities and work-item progress, deliveries, document stages, "done" activities, procurement stages → task percent, actual start and finish. Attendance hours come from approved reports (07:6479-6484). Sub-contractor statements are reconciled against approved reports (07:10313, 07:10686-10690). Direct cost posting from a report was not found (not verified); labour cost follows the timesheet/payroll path.
- **Addenda** (s12:1-29, s11:1-25): after approval, notes and up to 4 photos per addendum, 20 per report; never change content, `rev` or approval. The author writes into his report (`r.add`), others into the project document (`P.drx[author|key]`); merged last-write-wins with tombstones.
- **Employer certificate** (s13:1-35): a separate layer (`cl`) holding the employer's status and line changes with our decision per change; only accepted changes alter the effective quantity, at the report's own date; nothing is written back to the report; a locked period blocks decisions that change numbers. Details not verified.

## 8. Fixed routes not on the engine

| Route | Steps | Stored | Ref |
|---|---|---|---|
| Daily report | reporter → unit approver | per-user docs | section 7 |
| Legacy form chain (ks, cpr, sp, old forms) | named users in order + supervisor → PM | `fap` per approver | 07:6897-6916 |
| Monthly timesheet | site admin sends → PM (configured PM, else admin) → HQ admin; return; HQ reopen; payroll finalise only after HQ approval | `wf` inside the shared month document + mirror `frs/tsw~pid~month` | 07:10648-10678, 07:12169-12174, 07:15281-15285 |
| Petty cash | top-up form approved (supervisor → PM) → HQ approves → HQ pays → site confirms receipt; expense statement → documents package → HQ audit | `frs` records `k:'hq'` valid only from owner / `hq, hqa, ceo` jobs / admins (07:9231-9244); `k:'site'` (07:9623-9640) | 07:9210-9218, 07:9585 |
| HR forms after approval | hiring: HQ registers employment; contract and settlement: HQ confirms | `frs` `k:'hq', a:'hrr'` | 07:10637-10643, 07:15954-15957 |
| Sub-contractor statement | site → supervisor reconciliation → PM → HQ → paid; return; edits after approval reset to draft by signature | inside project document `P.sst[]` | 07:10683-10698; later phases in `analysis/subcontractor.md` |
| Legacy management approval (items without `mga.wf`) | PM → CEO (optional) | inside the subject, `o.mga.req / ap[]` | 07:9865-9906 |
| Stoppage register | anyone on site logs → supervisor / PM / admin confirms; void | `frs` `k:'stp'`, `stpx` | 07:11465-11477, 07:11534-11535 |
| Welfare services daily statistics | site admin → supervisor → PM → HQ | not verified | 07:32311, 07:12395 |
| Outgoing letter | drafter → configured signatory | not verified | 07:32313, 07:13021 |

The unified inbox merges all of these with engine items (07:15947-15977, 07:33042-33050).

## 9. Authority and integrity gaps

All checks run in the browser; each record is written by its actor under his own path; the owner can also write into other users' paths (07:6924, 07:26953-26957, s11:5-7).

| # | Gap | Evidence |
|---|---|---|
| 1 | The pinned route lives in the requester's own document. Actions are checked against `sub.steps`, never against the template `ver`; a crafted submission can name any approver or flag a group `self` and be self-approved. | 07:23541, 07:23473, 07:23498 |
| 2 | Any user can supersede someone else's submission: the "latest" per `type|rk` is the highest `round` across all users. | 07:23382-23388, 07:23485 |
| 3 | The requester can rewrite his submission (same `sid`) after approvals; `a.sig` is stored but never compared. | 07:23554, 07:23487-23519 |
| 4 | Change detection (`chg`) only works when the subject's project is open; from the cross-project inbox a changed document can be approved. | 07:23492, 07:23918 |
| 5 | Action time `at` is the actor's clock; delegation windows and deadlines trust it. | 07:23466, 07:23554 |
| 6 | No immutable trail: a changed decision overwrites the same doc; an actor can delete his approval after the effect was applied; cancelling a delegation or removing an admin changes past outcomes. | 07:23556, 07:23467, 07:23501 |
| 7 | Self-approval: allowed for non-money requests when no one else exists (reason required); always for owners under owner-only mode, with auto-approval. | 07:32231, 07:23553, 08:1883-1897 |
| 8 | The side effect of final approval runs on whichever client approves or next opens the project, with that user's write rights; the approval record and the effect are not atomic. | 07:23558, 07:23564-23567 |
| 9 | Reject is final only in the UI. | 07:23538, 07:23598 |
| 10 | An approval counts for the first matching group only, so one person in two groups of an `all` step cannot complete it; under owner-only mode an older submission with a multi-group `all` step can only be passed by admin skip (scenario value `H1`). `same:false` has the same effect on multi-step routes. | 07:23498, 07:23507, 07:23505 |
| 11 | Legacy forms: chain `f.ch` is in the author's document; with an empty chain an approval is valid if the approver is an admin **or the viewer himself is an admin**, so status differs per viewer. Same pattern in `drValidApprover`. | 07:6901-6902, 07:4779-4780 |
| 12 | Daily report approvals are validated against the current access list and bind only to `rev`, not to content; removing an approver un-approves history and moves progress. | 07:4797-4803, 07:5081-5086 |
| 13 | Timesheet, sub-contractor statement and legacy management approval states are plain fields in shared documents writable by any project writer. | 07:10664-10671, 07:9900-9905 |
| 14 | Templates: no transaction, versions editable in place; form numbers are max + 1 without a claim. | 07:23741-23744, 08:7642-7646 |
| 15 | No escalation, no reminders, no holiday calendar; `fch` steps have no deadline by default. | 07:23480, 07:23639, 07:32889 |

## 10. Proposed golden-master scenario

Run in the browser console of the synthetic legacy build. Required globals: `S` (with `S.wf.aIx`, `S.wf.dlg`, `S.acl`), `wfResolveDef`, `wfState`, `DAY`, and a writable global `WF_OWN_ONLY` (08:1862). It swaps `S.acl`, `S.wf.aIx`, `S.wf.dlg` and `WF_OWN_ONLY` and restores them in `finally`; it calls no write function. The request type `gmT` and project `gmP` are fictional (no `WF_SUBJ` entry, not the open project). Parts A, B, C and G run the engine with the owner-only override off, part D with it on (as shipped). Output is independent of the current date as long as it is run after January 2026 (deadline lengths are reported, not `late`).

```js
(() => {
  const H = 3600e3, T0 = Date.UTC(2026, 0, 5, 8), T2 = T0 + 48 * H;
  const keep = { acl: S.acl, aIx: S.wf.aIx, dlg: S.wf.dlg, own: WF_OWN_ONLY };
  const acl = { ownerIds: ['gmOwn'], admins: ['gmAdm'], people: { gmCeo: { job: 'ceo' }, gmFin: { job: 'ceo' } },
    wfr: { gmP: { sup: ['gmSup'], pm: ['gmPm'] }, _c: { pc: ['gmPc'], fin: ['gmFin'], wh: ['gmObs'] } } };
  const def = { v: 7, th: { A: 1000, B: 5000 }, merge: true, same: true, steps: [
    { id: 's1', n: 'S1', ap: [{ r: 'sup' }], mode: 'one', days: 2, sr: 1 },
    { id: 's2', n: 'S2', ap: [{ r: 'pm' }], mode: 'one', days: 2 },
    { id: 's3', n: 'S3', ap: [{ r: 'pc' }, { r: 'fin' }], mode: 'all', days: 3, cond: { f: 'amt', op: 'ge', th: 'A' }, esc: 'pm' },
    { id: 's4', n: 'S4', ap: [{ r: 'ceo' }], mode: 'one', days: 3, cond: { f: 'amt', op: 'ge', th: 'B' } },
    { id: 'n1', n: 'N1', k: 'nt', ap: [{ r: 'wh' }] }] };
  const one = { v: 1, th: {}, steps: [{ id: 'a', n: 'A', ap: [{ r: 'pm' }], mode: 'one' }] };
  const V = (amt, money) => ({ type: 'gmT', money, amt, cur: 'IRR', pid: 'gmP' });
  const enc = R => [R.err ? 1 : 0].concat(R.steps.map(s => s.id + ':' + (s.k === 'nt' ? (s.nt ? 'N' : 'n') : s.skip ? (s.sr ? 'R' : '-') : s.mode) + ':' +
    s.g.map(x => x.u.join('+') + (x.fb ? '*' : '') + (x.self ? '!' : '')).join('|')));
  const act = (sid, rd, by, st, a, h, base) => ({ sid, sb: 'gmReq', rd, st, a, by, at: (base || T0) + h * H, note: 'gm' });
  const run = (sub, L) => {
    S.wf.aIx = new Map([[sub.id, L.slice().sort((p, q) => p.at - q.at)]]);
    const W = wfState(sub), o = [W.st];
    if (W.st === 'sub') o.push(W.step.id, (W.since - sub.at) / H, W.due ? (W.due - W.since) / DAY : null, W.ok.length); else if (W.step) o.push(W.step.id);
    if (W.st === 'ok') o.push((W.at - sub.at) / H);
    if (W.a) o.push(W.a.by);
    o.push((W.steps || []).map(x => x.st + (x.ok ? '(' + x.ok.map(k => k.a.by + (k.v.ob ? '>' + k.v.ob : '') + (k.mg ? '~' : '')).join(',') + ')' : '')).join(' '));
    return o;
  };
  try {
    S.acl = acl; S.wf.dlg = new Map([
      ['gmSup|g1', { id: 'g1', by: 'gmSup', to: 'gmDel', d1: '2026-01-05', d2: '2026-01-06', types: ['gmT'] }],
      ['gmPm|g2', { id: 'g2', by: 'gmPm', to: 'gmDel', d1: '2026-01-05', d2: '2026-01-31', types: ['pr'] }],
      ['gmCeo|g3', { id: 'g3', by: 'gmCeo', to: 'gmDel', d1: '2026-01-01', d2: '2026-12-31', types: '*', off: 1 }]]);
    /* ---- A: engine without the owner-only override ---- */
    WF_OWN_ONLY = false;
    const A = { R1: enc(wfResolveDef(def, V(500, true), 'gmReq')), R2: enc(wfResolveDef(def, V(1000, true), 'gmSup')),
      R3: enc(wfResolveDef(def, V(5000, true), 'gmPm')) };
    S.acl = { ownerIds: ['gmReq'], admins: [], people: {}, wfr: {} };
    A.R4a = enc(wfResolveDef(one, V(10, false), 'gmReq')); A.R4b = enc(wfResolveDef(one, V(10, true), 'gmReq'));
    S.acl = acl;
    const R = wfResolveDef(def, V(5000, true), 'gmReq');
    const s1 = { id: 'gm~r1', by: 'gmReq', type: 'gmT', rk: 'gm', round: 1, at: T0, merge: true, same: true, steps: R.steps };
    const s2 = Object.assign({}, s1, { id: 'gm~r2', round: 2, at: T2 });
    const a1 = act('gm~r1', 1, 'gmReq', 's1', 'ok', 1), a2 = act('gm~r1', 1, 'gmX', 's1', 'rej', 1), a3 = act('gm~r1', 1, 'gmDel', 's1', 'ok', 2);
    const B = { E0: run(s1, []), E1: run(s1, [a1, a2]), E2: run(s1, [a1, a2, a3]),
      E3: run(s1, [a1, a2, act('gm~r1', 1, 'gmDel', 's1', 'ok', 72)]),
      E4: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmPm', 's2', 'ret', 3)]),
      E5: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmPm', 's2', 'rej', 3)]),
      E6: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmReq', '', 'wd', 3)]),
      E6b: run(s1, [a1, a2, a3, act('gm~r1', 1, 'gmX', '', 'wd', 3)]) };
    const b0 = act('gm~r2', 1, 'gmSup', 's1', 'ok', 1, T2), b1 = act('gm~r2', 2, 'gmSup', 's1', 'ok', 1, T2), b2 = act('gm~r2', 2, 'gmPm', 's2', 'ok', 2, T2),
      b3 = act('gm~r2', 2, 'gmPc', 's3', 'ok', 3, T2), b4 = act('gm~r2', 2, 'gmFin', 's3', 'ok', 4, T2),
      b5 = act('gm~r2', 2, 'gmX', 's4', 'ovr', 5, T2), b6 = act('gm~r2', 2, 'gmAdm', 's4', 'ovr', 6, T2);
    const noSame = Object.assign({}, s2, { same: false }), noMerge = Object.assign({}, s2, { merge: false });
    const C = { F0: run(s2, [b0]), F1: run(s2, [b0, b1, b2, b3]), F2: run(s2, [b1, b2, b3, b4]), F3: run(noSame, [b1, b2, b3, b4]),
      F4: run(noMerge, [b1, b2, b3, b4]), F5a: run(noSame, [b1, b2, b3, b4, b5]), F5b: run(noSame, [b1, b2, b3, b4, b5, b6]) };
    const sm = { id: 'gm~m', by: 'gmReq', type: 'gmT', rk: 'gmm', round: 1, at: T0, merge: true, same: true,
      steps: [{ id: 'm1', n: 'M', mode: 'min', min: 2, g: [{ l: 'x', r: '', u: ['gmA', 'gmB', 'gmC'] }], skip: false, sr: 0, days: 0, esc: '' }] };
    const m1 = act('gm~m', 1, 'gmA', 'm1', 'ok', 1), m2 = act('gm~m', 1, 'gmA', 'm1', 'ok', 2), m3 = act('gm~m', 1, 'gmB', 'm1', 'ok', 3);
    const G = { G0: run(sm, [m1, m2]), G1: run(sm, [m1, m2, m3]) };
    /* ---- D: the same inputs with the shipped owner-only override ---- */
    WF_OWN_ONLY = true;
    const RO = wfResolveDef(def, V(500, true), 'gmOwn');
    const so = { id: 'gm~o', by: 'gmOwn', type: 'gmT', rk: 'gmo', round: 1, at: T0, merge: true, same: true, steps: RO.steps };
    const D = { R5: enc(wfResolveDef(def, V(5000, true), 'gmPm')), R6: enc(RO),
      H1: run(s1, [act('gm~r1', 1, 'gmOwn', 's1', 'ok', 1)]),
      H2: run(so, [Object.assign(act('gm~o', 1, 'gmOwn', 's1', 'ok', 1), { sb: 'gmOwn' })]) };
    return JSON.stringify({ A, B, C, G, D });
  } finally { S.acl = keep.acl; S.wf.aIx = keep.aIx; S.wf.dlg = keep.dlg; WF_OWN_ONLY = keep.own; }
})()
```

Legend: a route starts with `1` if resolution returned an error, else `0`; then one entry per step = `id:state:groups` (`one|all|min` active, `-` skipped by condition, `R` skipped because the requester holds the role, `N` notify; groups separated by `|`, people by `+`, `*` admin fallback, `!` self). Status = `[state, step, hours from submission to "waiting since", deadline length in days, valid approvals so far, trail]`; for `ok` = `[ok, hours to completion, trail]`; trail shows per step `>` delegated-for and `~` merged from an earlier step.

Expected (hand-derived from the cited lines, then confirmed by evaluating exactly those lines in JavaScriptCore under four time zones; **not yet run in the browser build**):

```json
{"A":{
"R1":[0,"s1:one:gmSup","s2:one:gmPm","s3:-:gmPc|gmFin","s4:-:gmCeo+gmFin","n1:N:gmObs"],
"R2":[0,"s1:R:","s2:one:gmPm","s3:all:gmPc|gmFin","s4:-:gmCeo+gmFin","n1:N:gmObs"],
"R3":[0,"s1:one:gmSup","s2:one:gmOwn+gmAdm*","s3:all:gmPc|gmFin","s4:one:gmCeo+gmFin","n1:N:gmObs"],
"R4a":[0,"a:one:gmReq*!"],
"R4b":[1,"a:one:*"]},
"B":{
"E0":["sub","s1",0,2,0,"act()"],
"E1":["sub","s1",0,2,0,"act()"],
"E2":["sub","s2",2,2,0,"ok(gmDel>gmSup) act()"],
"E3":["sub","s1",0,2,0,"act()"],
"E4":["ret","s2","gmPm","ok(gmDel>gmSup) ret"],
"E5":["rej","s2","gmPm","ok(gmDel>gmSup) rej"],
"E6":["wd","gmReq",""],
"E6b":["sub","s2",2,2,0,"ok(gmDel>gmSup) act()"]},
"C":{
"F0":["sub","s1",0,3,0,"act()"],
"F1":["sub","s3",2,4,1,"ok(gmSup) ok(gmPm) act(gmPc)"],
"F2":["ok",4,"ok(gmSup) ok(gmPm) ok(gmPc,gmFin) ok(gmFin~) skip"],
"F3":["sub","s4",4,4,0,"ok(gmSup) ok(gmPm) ok(gmPc,gmFin) act()"],
"F4":["sub","s4",4,4,0,"ok(gmSup) ok(gmPm) ok(gmPc,gmFin) act()"],
"F5a":["sub","s4",4,4,0,"ok(gmSup) ok(gmPm) ok(gmPc,gmFin) act()"],
"F5b":["ok",6,"ok(gmSup) ok(gmPm) ok(gmPc,gmFin) ovr skip"]},
"G":{
"G0":["sub","m1",0,null,2,"act(gmA,gmA)"],
"G1":["ok",3,"ok(gmA,gmA,gmB)"]},
"D":{
"R5":[0,"s1:one:gmOwn","s2:one:gmOwn","s3:one:gmOwn","s4:one:gmOwn","n1:N:gmObs"],
"R6":[0,"s1:one:gmOwn!","s2:one:gmOwn!","s3:-:gmOwn!","s4:-:gmOwn!","n1:N:gmObs"],
"H1":["sub","s3",1,3,1,"ok(gmOwn) ok(gmOwn~) act(gmOwn~)"],
"H2":["ok",1,"ok(gmOwn) ok(gmOwn~) skip skip skip"]}}
```

Why each value: `R1` 500 < A skips s3 and s4. `R2` requester is the supervisor → s1 skipped by `sr`; 1000 ≥ A runs s3. `R3` requester is the only PM → s2 falls back to owner + admin. `R4a/R4b` nobody else exists: non-money falls to the requester (`self`), money is refused. `E1` self-approval and an outsider's reject are ignored. `E2` delegate inside the window counts for the supervisor; `E3` same delegate two days after the window does not. `E6` a withdraw record wins even after an approval; `E6b` only the requester's does. `F0` an action of another round is ignored; deadline 2 working days from Wednesday crosses Friday → 3 days. `F1` parallel step waits for the second group. `F2` the finance approver is also in the CEO group, so the CEO step is completed by merge. `F3/F4` with `same:false` or `merge:false` it is not. `F5a/F5b` skip-step counts only from an admin. `G0/G1` `min` counts distinct people. `R5/R6/H2` owner-only mode. `H1` gap 10.

## Open questions

1. Is `WF_OWN_ONLY = true` the intended production state, or a temporary measure (the code comment says "for now")? The target design depends on it.
2. Should the dead `sc/nsc/scA` payment conditions be restored as designed (separate sub-contractor route) or dropped?
3. Should `ks`, `cpr`, `sp` move to the engine like the other forms?
4. Is reject meant to be final (block a new round), and should withdraw be refused after the first approval at the data level?
5. Should cancelling a delegation keep approvals already given?
6. Real behaviour of the server rules for `wfd`, `acl` and cross-path writes by the owner was not tested.
