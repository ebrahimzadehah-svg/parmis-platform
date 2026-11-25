# Procurement and purchase-to-pay — legacy logic (draft)

Status: draft from static code reading only (no browser, no server). Nothing here was executed.
References: `07:N` = `baseline/src/07-app.js` line N, `08:N` = `baseline/src/08-fix.js`, `10:N` = `baseline/src/10-parmis-pay.js`.
"Active" = last definition in load order per `docs/phase0/function_map.json`; most functions are *wrapped*, so the active behaviour is the whole chain.
Read together with `subcontractor.md` (subcontractor payment path) and `DEVIATION_REGISTER.md` (D-53 is confirmed and widened in §4.3).

**Naming trap:** `prq` means two unrelated things. `S.P.prq[]`, `prqL`, `prqState`, `ACT['prq.*']` (07:24059 ff.) = *payment request*. `prqQ`, `prqEv`, `prqLines`, `prqAward`, `WF_T.prq` (07:33590 ff., 08:8207 ff.) = *RFQ / enquiry package*. Likewise `PO-nnn` is a purchase order (07:23836) and `PO-<year>-nnnn` is a *payment order* (10:644).

Generations found (all partly live):

| Gen | Section | What it added |
|---|---|---|
| cmt / cf | 07:7880-8022 | manual commitments (`S.P.cmt`), remaining commitment, project cash-flow forecast |
| x.wh / x.po | 07:10415-10492 | site warehouse slips, order book with delivery milestones and vendor documents |
| cadv / cplan / cref / cmthq | 07:17858-18240 | advance link, payment plan per commitment, child ("future") commitments, HQ editing |
| wfa / wf | 07:23211-23784 | cancel-not-delete, segregation of duties, workflow engine |
| p2p | 07:23786-24157 | PR → PO → commitment → GRN → invoice → 3-way match → payment request → posting; supplier master |
| prc / prcscope | 07:30491-30932 | procurement file per item: spec → enquiry → offers → submission to employer → decision → PO; scope of our obligation; daily-report link |
| wfx | 07:32136-32230 | replacement condition engine and route resolver |
| rfq | 07:33590-33980 | lots, equalised price, weighted scoring, internal approval `prq` |
| fix 28/32/34/48/83/s85/s86 | 08:1380, 1775, 1860, 2960, 7748, 8207, 8775 | per-vendor lots, non-conformities, owner-only approvals, consulting fee, supplier bank, lot-by-lot evaluation, working-day units |
| pay chain | 10:1-978 | schedule lines, release owner, split/hold, batch, payment documents, forecast, bulk release |

---

## 1. Data model

Project data hangs off `S.P` (one document per project). Supplier master and workflow records live outside the project.

| Entity | Storage | Fields | Ref |
|---|---|---|---|
| Supplier master | `vnd/<id>` (company-wide), cache `S.vnd.m` | `id, n, nid, kind, tel, city, grp, al[]` (old names), `at, by, off`; later: `br, st` (ok/ap/in/bl), `rate` 1-5, `role[], cat[], goods[], brands[], eco, reg, mob, fax, em, web, soc{}, prov, post, ad, cts[], bank{bn, sh, ac}, note, src{}, prj[]` | 07:23796-23803; 08:7853, 08:7938, 08:7960-7964 |
| Procurement vendor (per project) | `S.P.prc.vnd[]` | `id, n, ct, tel, em, ad, g` (= master id) | 07:30754, 07:33919 |
| Procurement item | `S.P.pit[]` (`k` empty = purchase item) | `id, no, ti, g` (WBS group), `q` (MTO row), `dc`, `m` (manual WBS map) | 07:30508, 07:4722 |
| Procurement file | `S.P.prc.r[<pit id>]` | `spec{d, std, qty, u, need, docs[], files[], ok, L[] lots, buy}`, `rfq[]`, `quo[]`, `sub{rec, aw, why, lt, dt, due, no, wfDone, apOk, tbe}`, `dec{k, q, aw, dt, no, lt}`, `ev{w, m, vat, vatC, retD, fx{}, sth}`, `end`, `po, pos[]`, `log[]` (max 200), `hist[]` | 07:30506-30512, 07:33610 |
| Procurement config | `S.P.prc.cfg` | `minQ` 3, `vDays` 7, `eDays` 10, `end` (sub/apr/po/dlv) | 07:30500, 07:30506 |
| Enquiry row | `r.rfq[]` | `id, v, lt` (letter), `dt, due, no, ln[]` (lots sent to this vendor) | 07:30755; 08:1388 |
| Lot | `r.spec.L[]` | `id, d, std, qty, u`; default one lot from spec / MTO row | 07:33612-33616 |
| Offer | `r.quo[]` | `id, v, dt, no, val, tc` (ok/dev/no), `cur, amt, lp{lot→unit price}, lc{lot→ok/dev/no/x}, lb{}, disc, vat` (ex/in/na), `adv, cr, crD, crDU, ret, retD, dlv, dlvU, tr, trc, war, vr` (0-5), `nc[]{cat, t, sev, a, l}, alt, ms{}` (manual scores), `npen, aon, files[]` | 07:33626-33648; 08:1790-1826, 08:8237, 08:8796 |
| Purchase request | form `tp:'pr'` at `u/<uid>/frm/<id>`, key `<by>|<id>` | `f{u, need, urg, why, cur, cbs, pit}`, `r.it[]{item, spec, qty, unit, up, amt, note}`, `no, rev, st, wfe, cx` | 07:6842-6844, 07:6923, 07:23844-23849 |
| Purchase order | `S.P.po[]` | `id, no, pr, pit, pv, ti, vnd` (text), `vid, amt, cur, fx, cbs, items[]{item, spec, qty, unit, up}, quotes[]{vid, vn, amt, cur, note, file, at}, selWhy, ms{po,vdr,fat,ship,port,clr,site → {p, a}}, vdr[]{no, ti, rev, st, due}, inco, org, note, cmt, rel{at, sid}, wfDone` | 07:10450-10492, 07:23934-23937 |
| Commitment | `S.P.cmt[]` | `id, type` (po/sc/svc), `no, vendor, vid, title, cbs, date, due, amount` (base currency), `cur, orig, rate, st` (open/closed/cancel), `po, src, ref` (parent), `plan[]{id, date, amt, note}, settle` | 07:7880-7883, 07:23925-23931, 07:18036 |
| Goods receipt | `S.P.grn[]` | `id, no` (GRN-nnn), `po, date, bl, note, lines[]{i, item, qty, acc, rej, note}, by, at` | 07:24007 |
| Supplier invoice | `S.P.inv[]` | `id, po, vid, vno, date, cur, tax, lines[]{i, qty, up}, file, by, at` | 07:24046 |
| Payment request | `S.P.prq[]` | `id, no` (PAY-nnn), `inv, cmt, kid, po, vid, payee, amt, cur, due, note, files[], by, at, apr{at, sid}, wfDone, cx, paid{date, ref, by, at, cost, amt}, sch[]{i, amt, date, prio, hold{why, by, at}}, pays[]{id, line, amt, date, ref, bank, bat, cost, pv, at, by}, pono, poAt, poBy` | 07:24089, 10:46-56, 10:204-212, 10:649-655 |
| Payment batch | `S.P.pbat[]` | `id, date, ref, bank, bankN, bal, lines[]{q, i, amt, pv}, exc[]{q, i, amt, why}, by, at` | 10:412, 10:601 |
| Payment document | no own record: payment order = `q.pono`; payment voucher = `q.pays[].pv` (`PV-<year>-nnnn`) | printed by `payPoDoc`, `payPvDoc` | 10:510-517, 10:687, 10:726 |
| Warehouse slip | `S.P.wh[]` | `id, date, k` (out/ret/waste), `q` (MTO row), `qty, to, ref, by, at` | 07:10416, 07:10444 |
| Workflow | `wfd/<type>` templates; `u/<uid>/wfs`, `wfa`, `wfg` | submission pins version, resolved steps, `sig`, `amt, am0, cur, pid, no, ti` | 07:23330-23336, 07:23541 |

`S.P.grn`, `S.P.inv` are read only inside p2p.js; `S.P.pbat` is written at 10:601 and never read (no batch list screen).

---

## 2. Process and states

### 2.1 Two parallel chains

**Chain A — procurement file (hard-coded, no workflow engine except one optional step).** Stage dates come from letters and manual dates, `prcStages` 07:30584-30594 (wrapped 08:8629, 08:8897, 08:8995):

| # | Stage | Reached when | Ref |
|---|---|---|---|
| 0 | Specification | `spec.ok` set; needs description, document or file | 07:30746 |
| 1 | Enquiry / offers | date of the `minQ`-th offer | 07:30587-30588 |
| 2 | Submission to employer | date of the issued letter or `sub.dt` | 07:30589, 07:30779-30790 |
| 3 | Employer decision | `dec.k === 'apr'` with `dec.q` and `dec.dt` | 07:30590, 07:30795-30797 |
| 4-7 | PO, manufacture/VDR, FAT, delivery | actual dates on order-book milestones `po, vdr, fat, site` | 07:30591-30592 |

Status text and lateness: `prcStat` 07:30601-30619 (vendor reply due = enquiry date + `vDays`; employer due = submission + `eDays`). Employer decisions: waiting / approve / re-enquire / fix (07:30503); a new round archives `rfq, quo, sub, dec` into `hist` (07:30798). "Our obligation" ends at sub / apr / po / dlv per project or item (07:30500, 07:30857-30858); later stages are excluded from progress and daily report (07:30860-30870). Fewer than `minQ` offers only asks for confirmation (07:30783). Optional internal approval of the result is workflow type `prq` (PM, then CEO if amount ≥ threshold B) and writes `sub.rec` (07:33890-33900, 08:8715-8728); `sub.apOk` is used only as report text (08:5914), so it gates nothing. `prc.po` creates an order-book PO from the decided offer (one per awarded vendor in lot mode) with vendor *text*, total amount and planned dates, without items, `vid` or PR (07:30800, 08:8638-8654). All edits need only `prcEd()` = daily-report edit right (07:30505).

**Chain B — purchase-to-pay on the workflow engine** (`WF_T` pr / po / pay / mex, 07:23340-23345):

| Step | Transition | Who | Creates / locks | Ref |
|---|---|---|---|---|
| PR draft → submitted | "send for approval"; estimated amount must be > 0 | form author | `f.wfe = 1`, workflow submission | 07:23882-23893 |
| PR approved | default: site head → PM → control + finance (≥ A) → CEO (≥ B) | resolved approvers | nothing on the form; state derived | 07:23356-23360, 07:23877-23879 |
| PR → PO | only when PR workflow is `ok` and same project | `p2pEd()` | PO with items, currency, cost centre copied; number `PO-nnn` | 07:23934-23938 |
| PO draft → submitted | supplier and amount > 0; selection reason if > 1 quotes | `p2pEd()` | editing disabled only while `sub` | 07:23921-23922, 07:23942 |
| PO approved | default: PM → HQ finance → CEO (≥ B) | approvers | commitment created or updated, `o.cmt`, `o.rel` | 07:23361-23364, 07:23925-23931 |
| PO changed after approval | any edit changes `sig` → state `chg`; commitment keeps old amount until re-approval | `p2pEd()` | — | 07:23492, 07:23949, 07:23955 |
| Goods receipt | PO has a commitment | `p2pEd()` | `GRN-nnn`; accepted ≤ received; reject reason mandatory | 07:23998, 07:24004-24007 |
| Invoice | at least one GRN (button only) | `p2pEd()` | invoice; match computed live, never stored | 07:23957, 07:24040-24047 |
| Mismatch → exception | workflow `mex`: PM → HQ finance | approvers | `invSt.ex` | 07:24025-24034, 07:23369-23371 |
| Payment request | invoice matched or exception approved; amount ≤ invoice − open requests + 0.5 | `p2pEd()` | `PAY-nnn`, auto-submitted to `pay` | 07:24080, 07:24087-24092 |
| Payment approved | chain in §2.3; approver may split or hold lines | approvers | `q.apr`; payment order number on `wf.do` | 07:24070, 10:668-678 |
| Posting, single path | state `apr`; payer ≠ requester unless admin; bank reference mandatory | `p2pEd()` | cost row, `q.paid`, child commitment closed | 07:24096-24112 |
| Posting, batch path | released and due lines; balance check | `p2pEd()` | cost row per line, `q.pays[]`, PV number, batch record | 10:521-604 |
| Cancel request | only draft / returned / rejected, with reason | `p2pEd()` | `q.cx` | 07:24113 |

Request states (`prqState`, 07:24061 wrapped 07:27990, 07:29017): cx, paid, winv, draft, sub, apr, rej, ret. Payment-order states (`payPoSt`, 10:658-664): cancelled / open / partial / settled. Line states (`pschLineSt`, 10:72-79): done / hold / late / soon / due.

Not on the engine: commitments entered by hand (07:7985-7988, 07:18119), commitment payment plan (07:18030 ff.), order-book milestones (07:10488-10492), warehouse slips (07:10444), manual cost entry (07:2653). A non-PO commitment starts a payment request directly (07:24139, 07:24081); a commitment that has a PO is refused and sent to the GRN → invoice route (07:24081).

### 2.2 Workflow engine essentials

- State is a pure function of submission + actions (`wfState` 07:23487-23520): wd, gone, chg (signature differs), rej/ret, sub (with step, due, late), ok.
- Step modes one / all / min (07:23507-23509); `merge` (default on) carries one person's earlier approval into later steps (07:23504); admin override with reason, not on own money request (07:23501, 07:23549).
- Route resolved and pinned at submission (07:23532-23543); active resolver is `wfResolveDef` 07:32209-32233, then wrapped by 08:1869.
- Amount condition compares the rial equivalent (`p2pIrr`, today's rate, 07:23833) with thresholds A / B stored in the published template; an unset threshold makes the step run (07:32165).
- Final approval effect runs once per submission (`wfApply` 07:23562) and is retried when the project opens (07:23782).
- Deadlines count days skipping Friday only (07:23480).

### 2.3 Payment approval chain (default template after all layers)

`WF_DEF0.pay` is replaced at 07:28577-28582 and gets a first step at 10:183: (1) release by the obligation owner `@own`, (2) finance expert [cond `sc`], (3) finance manager [`sc`], (4) PM [`nsc`], (5) HQ finance [`nsc`], (6) CEO sets amount and date [`scA`]. Owner role by source (10:90-98, 10:122-134): PO / invoice → commercial (`com`), subcontractor → PM, other commitment → by type (10:114-120), free request → unit head or HQ finance. The amount used for thresholds is the whole obligation, not the request (`payObligTotal` 10:146-158, applied 10:162-171) so splitting cannot dodge the CEO step. See flaws F-01 and F-02 for what actually happens to these conditions and approvers.

---

## 3. Calculations

### 3.1 Offer equalisation — `prqQ` (07:33626-33648, wrapped 08:1790, 08:8237, 08:8796)

Per offer `z`, lots `L`, evaluation settings `ev` (defaults: weights p60 d15 w10 v15, money rate 3 %/month, VAT 10 %, compare ex-VAT, retention release 90 days; 07:33601, 07:33610):

- `rate`: 1 for project currency; IRR↔IRT ×10 / ×0.1; otherwise the manual evaluation rate `ev.fx[cur]`, 0 = excluded (07:33617).
- `vatF`: comparing ex-VAT → `1/(1+vat)` if the price includes VAT, else 1; comparing gross → `1+vat` if VAT is extra (07:33629).
- Payment factor `f = (adv·(1+m)^(dlv/30) + onDelivery + cr·(1+m)^(−crD/30) + ret·(1+m)^(−retD/30)) / 100`, with `onDelivery = 100 − adv − cr − ret`; f = 1 if the percentages exceed 100 (07:33630-33631).
- Lot: `tot = unit price × qty`, `eq = tot × (1−disc) × vatF × rate × f` (07:33633-33639). Offer: `base = raw × (1−disc) × vatF × rate`, `eq = base × f + transport` (07:33642).
- Excluded: technical `tc = 'no'`, no price, no rate, percentages > 100 (07:33644); a "rejecting" non-conformity, whole offer or one lot (08:1790, 08:8241-8246). Working days ×7/6; transport in its own currency (08:8783-8809).

### 3.2 Scoring — `prcEval` (07:33649-33674, wrapped 08:1792, 08:8349)

Technical compliance is a gate, not a weighted score. Among valid offers covering all lots:
`price = minEq/eq·100`, `delivery = minDlv/dlv·100`, `warranty = war/maxWar·100`, `record = vr/5·100`; a criterion counts only if some offer has data and its weight > 0; `total = Σ score·weight / Σ active weights` (07:33652-33656). Order: total desc, eq asc, delivery asc (07:33657). Manual per-criterion scores `z.ms` and penalty `z.npen` replace or reduce it, floor 0 (08:1796-1801). Cheapest per lot: lowest lot `eq`, transport excluded (07:33660-33666).

Lot-by-lot mode (`prqLotEval` 08:8256-8346; default for multi-lot packages, single-award for packages submitted before a hard-coded date, 08:8218-8222): same four criteria per lot among that lot's valid offers (08:8268-8279); a basket's price score = `Σ lot minimum / (Σ basket price + transport)`, other criteria weighted by lot amount (08:8288-8295); all vendor combinations enumerated up to 10 units (08:8327); `adjusted = score − T × (vendors − 1)`, T default 2 points (08:8219, 08:8258, 08:8329); "all or none" offers are atomic (08:8313-8322); price below 30 % of the median of the others is flagged (08:8333-8334).

### 3.3 Commitment and remaining commitment

- PO approval: `amount = Σ qty × unit price` (or the header amount when there are no items, 07:23914); foreign currency → `orig`, `rate = fxConv(1, cur, base)` at today's rate, `amount = round(orig × rate, 9 dp)` (07:23929).
- Paid = Σ base amount of cost rows with `c.cmt = id` (07:7900); remaining per cost centre = Σ open commitments `max(0, amount − paid)` (07:7901). Commitments in the cost currency use `orig − cmtPaidCc` (07:7967-7968).
- EAC per cost centre: `uncommitted = max(0, budget − committed − actual outside commitments)`, `ETC = remaining commitment + (manual ETC or uncommitted)`, `EAC = actual + ETC` (07:7904).
- Child commitments are excluded from totals (07:18109); child remaining = parent total − parent paid − earlier children − itself (07:18097-18103).

### 3.4 Three-way match — `invMatch` (07:24014-24024)

Differences, zero tolerance: invoice currency ≠ PO currency; supplier ≠ PO supplier (only if both set); line not on the PO; invoice unit price > PO unit price; cumulative invoiced quantity up to and including this invoice > cumulative accepted quantity. `invAmt = Σ qty × price + tax` (07:24012). `invSt`: ok = matched or exception approved; `req` = open requests excluding cancelled and rejected; `paid` = requests with `q.paid` (07:24025).

### 3.5 Payment plan, split, hold

- No `q.sch` = one line of the full amount due on `q.due` (10:46-50). Split: line sum must equal the request amount ± 0.5 and no line below what it already paid (10:319-333); the request signature ignores `sch`, so approvals stay valid (07:24065). Deleting a line moves its amount to the last line (10:358-365).
- Hold: reason + review date, which overwrites the line's due date (10:341-349); unhold only removes the flag (10:352-356).
- Paid = Σ `q.pays` or, without it, `q.paid.amt ?? q.amt` (10:60-65); line left = line amount − payments tagged with that line (10:68-69). Payable = not held, left > 0.5, no date or date ≤ today (10:81).
- Reminders: unheld line ≥ 7 days late, or held line whose review date arrived (10:783, 10:871-879).

### 3.6 Cash forecasts (two, not reconciled)

1. Project cash flow `cfCalc` (07:8002-8022), monthly: past outflow = cost rows; future outflow = each open commitment's plan rows capped by its remaining amount, the rest spread weekly to its due date or forecast finish, plus uncommitted ETC by planned progress (07:8011-8015); inflow = unbilled contract value by planned progress with lag 45 days, retention at finish + maintenance (07:8017-8020).
2. Payment pipeline `payForecast` (10:786-811): unpaid lines of requests in `apr` or `sub`; sum due within N days (overdue included), overdue, held, undated; table by Jalali month against the sum of bank balances (10:815-830). Bank balance = Σ (debit − credit) of every ledger line whose first detail is that bank (10:415-431).

### 3.7 Purchase-consulting fee — `prcFeeLines` / `prcFeeSync` (08:2979-3018)

For a contract line with basis `prc` (stored as closure basis `cl` with `src.k = 'prc'`): one closure row per procurement item, `base = manual override, else round2(fxConv(selected offer amount, offer currency → line currency))` at today's rate (08:2986-2988, 08:2999); lot awards sum the awarded parts (08:2989-2994); `rate` from the line or parsed from a percentage in its title (08:2975, 08:3025). The row closes on the employer-decision date (stage 3) and the statement engine pays `rate × base` in the statement covering that date (C-70). Before the decision, an estimate uses the recommended offer (08:2997). Sync runs inside `pyCalcAll` and every `commit` (08:3017-3018).

### 3.8 Currency

| Use | Rate | Ref |
|---|---|---|
| RFQ comparison | manual per package; IRR/IRT fixed | 07:33617 |
| Workflow thresholds | today's rate to rial | 07:23833 |
| PO commitment | today's rate, stored on the commitment | 07:23929 |
| Cost row at payment | dated rate table, 2 dp | 07:4431, 07:33989 |
| Consulting fee base | today's rate | 08:2986 |
| Batch total / pipeline forecast | none: amounts of different currencies are added | 10:537, 10:801-810 |

### 3.9 Warehouse — `xWhBal` (07:10418-10422)

Received = material arrivals in approved daily reports (07:4879); `issued = out − returned`; `stock = received − issued − waste`; `loss = issued − theoretical use`; `loss % = (loss + waste) / issued` against an allowance (default 3 %).

---

## 4. Controls

### 4.1 Present

| Control | Ref |
|---|---|
| Requester removed from every approver group; money request fails if nobody else exists | 07:23453, 07:23458, 07:32222, 07:32231 |
| Payer ≠ requester on the single posting path (admins exempt) | 07:24098 |
| Self-approval of money forms forbidden in the old form flow | 07:23279-23286 |
| Amount thresholds A / B, conservative when unset; threshold on whole obligation | 07:32165, 10:146-171 |
| Route and template version pinned at submission; change after submission invalidates | 07:23541, 07:23492 |
| Cancel with reason instead of delete once a form has history | 07:23246-23260 |
| GRN only for approved PO; accepted ≤ ordered (cumulative); reject reason | 07:23998, 07:24006 |
| Mismatch blocks the payment request until exception approval | 07:24080 |
| Duplicate invoice: same number and same supplier id, per project | 07:24042 |
| Request ≤ invoice balance | 07:24087 |
| Duplicate cost warning (same reference, or same vendor + amount ± 1 within 30 days), overridable | 07:24103-24104, 07:24143-24148 |
| Bank reference mandatory; posting guarded by `q.paid` | 07:24102 |
| PO payment forced through GRN → invoice | 07:24081 |
| Batch cannot exceed the stated bank balance | 10:589 |
| Supplier duplicate warning on name / national id, overridable | 07:23813-23814, 08:7956-7957 |

### 4.2 Missing or ineffective

- One permission, `p2pEd()` = daily-report edit right, covers PO, GRN, invoice, payment request, posting and batch (07:23841, 10:522); no buyer / store / finance separation.
- Three-way match uses the *current* PO, editable after approval (07:23942, 07:23972, 07:24020-24021). Tax is not checked; no check of invoice total against PO total.
- Over-invoicing is detected, not prevented; received quantity is uncapped; no GRN or invoice cancel or reversal (the `cx` filters at 07:23996, 07:24013 have no setter).
- No cap on requests against a non-PO commitment (07:24081 only pre-fills); no check PO ≤ PR, and several POs per PR are possible (07:23934-23937).
- PO delete has no dependency check (07:10487); commitment amount editable and deletable by an admin (07:7986-7987).
- Supplier bank details: editable by any non-read-only user, no approval, only last `at/by` kept (08:7938, 08:7962, 08:7986, 07:23801); not used by payment documents (only Excel export, 08:8026). Blacklist status is a label only.
- Internal approval of the enquiry result is optional (§2.1).

### 4.3 Batch path versus single path (brief item 4 and D-53)

`payPost` (10:486-507) builds the cost row and calls `payRegister` itself; it never calls `ACT['prq.paygo']`, so none of its six layers run (07:24101, 07:28009, 07:28276, 07:29021, 07:29065, 10:476). **The subcontractor-side suspicion is confirmed, and the purchase side loses controls too.**

| Aspect | Single `prq.paygo` | Batch `pay.batgo` → `payPost` |
|---|---|---|
| Payer ≠ requester | yes (07:24098) | no check (10:522, 10:584) |
| Duplicate warning | yes (07:24103) | none |
| Cost row linked to commitment and cost centre | `cmt`, `cbs` set (07:24107) | neither set (10:493-498) → commitment never reduced (07:7900), cost centre guessed from category (07:7887-7896) |
| Amount | whole request | line balance from a snapshot taken when the dialog opened (10:524-526, 10:598) |
| Bank reference | per payment | one per batch (10:592); `bank` field stores the batch id (10:598) |
| Subcontractor hooks (cap, invoice hold, `o.paid/o.part`, advance as `scadv`, release into `s.rel`, no cost for liabilities) | yes (07:28009-28011, 07:28276-28279, 07:29021-29030, 07:29065) | none; advance and release rows get `src:'sst'` (10:497) and are booked against payables, not bank (07:18786-18789) |
| State re-check at posting | `apr` for subcontractor only (07:29023); purchase relies on the dialog opener (07:24097) | none after the dialog |
| Errors | toast | swallowed per line (10:598-599) |

Mixing paths overpays: after a partial batch payment `q.paid` is absent (10:209-210), the request stays `apr`, the single-path button is still shown (07:24129) and posts the *full* `q.amt` again (07:24102, 07:24107).

---

## 5. Links to other modules

| Module | Link | Ref |
|---|---|---|
| Daily report | procurement events of the day listed automatically; manual stage ticks disabled for items with a file; material arrival `dv` feeds received quantity | 07:30873-30903, 07:4879 |
| Warehouse | receipts come from the daily report, not from GRN; slips for issue / return / waste | 07:10418-10444 |
| WBS / progress | eight stage dates overlay item stages (earliest wins) and drive WBS progress; missing stage activities can be generated | 07:30596-30599, 07:30803-30810 |
| Order book | milestone actual dates give stages 4-7; GRN does not set "delivered" | 07:30591-30592, 07:10454 |
| Project costs | payment posting creates the cost row; manual cost entry still possible | 07:24107, 10:493, 07:2653 |
| Cost control / EVM | commitments and paid amounts feed committed, remaining, EAC | 07:7898-7908 |
| Accounting | vouchers derived on the fly from cost rows: debit expense by category, credit the single configured cash account (or subcontractor payable); no payable at invoice, no GR/IR | 07:18773-18791 |
| Employer statement | consulting fee rows synchronised into the contract line | 08:2979-3018 |
| Correspondence | enquiry, submission, follow-up and decision letters linked to the item; dates read from letters | 07:30515-30541, 07:30759-30794 |
| HQ finance | commitments of any project edited from head office | 07:18155-18169 |

---

## 6. Country-specific versus generic

Country-specific (Iran): Jalali year in voucher and order numbers with fallback 1405 (10:511, 10:641) and Jalali month buckets (10:827); toman/rial ×10 and a fixed domestic rate source (07:33617, 07:2530-2537); Friday-only weekend in deadlines (07:23480); 6-day working week (08:8782); VAT default 10 % (07:33610); legal / natural person, national id, economic code, SHABA, province list, local messaging apps (08:7853-7856, 08:7938); cheque / promissory note as guarantee type (07:33606); "at least three offers" and submission of three makers to the employer (07:4544, 07:30506); category names in Persian drive account mapping (07:24106, 10:490); solar-specific supplier categories (08:7831-7840).

Generic: PR → PO → commitment → GRN → invoice → match → request → release → batch; versioned approval templates with pinned routes; equalised price with payment-terms factor; weighted scoring and lot/basket selection; split / hold schedule; payment order versus payment voucher; scope-of-obligation setting.

---

## 7. Suspected flaws and risks

Code reading only; runtime not verified unless stated.

| # | Finding | Ref |
|---|---|---|
| F-01 | `WF_OWN_ONLY = true`: every active step goes to the application owner; the owner may act on any step; the owner's own requests (PR, PO, payment, exception) are approved automatically at submission. Segregation of duties and the role chain are effectively off. | 08:1862-1903 |
| F-02 | Conditions `sc`, `nsc`, `scA` of the default payment chain are not evaluated: `wfCondOk` is replaced by `wfxCondOk`, which has no such cases and returns true; the active resolver calls it directly. All six steps run for every payment regardless of type and amount. | 07:28576, 07:32159-32173, 07:32193, 07:32220 |
| F-03 | Bulk release reads `sub.v.amt`, which is never written (amount is `sub.amt`); with threshold A set, every pending payment counts as "below threshold" and can be signed in bulk. It also approves whatever step is current, not only the release step, and skips payment-order numbering. | 10:913-914, 07:23541, 10:944-952 |
| F-04 | Batch posting drops the commitment and cost-centre link; remaining commitment, EAC, cash flow and the next request's default amount stay overstated. | 10:493-498, 07:7900, 07:24081 |
| F-05 | Batch path bypasses payer ≠ requester, duplicate warning and all subcontractor hooks (D-53 confirmed). | §4.3 |
| F-06 | Overpayment by mixing paths (partial batch, then full single posting). | 10:209-210, 07:24102-24109 |
| F-07 | Match against a PO that can be edited after approval; raising the PO price makes a higher invoice "matched". | 07:23942, 07:24020 |
| F-08 | Tax amount unchecked; lower price accepted silently; duplicate test is exact text and per project. | 07:24012, 07:24042 |
| F-09 | No reversal of GRN, invoice or payment; PO delete orphans commitment, receipts, invoices and requests. | 07:10487 |
| F-10 | Two receipt records (GRN per PO line, daily report per MTO row) and two vendor lists (project list, company master) with no reconciliation; warehouse allows negative stock. | 07:4879, 07:24007, 07:30754, 07:10444 |
| F-11 | PO from the procurement file has no items, so it cannot be received, invoiced or paid until items are typed again; the award amount is not carried into a checked PO. | 07:30800, 07:24081 |
| F-12 | Idempotency: posting is check-then-write on a client copy; batch works from a dialog snapshot; batch records are never shown; per-line errors swallowed. | 07:24102, 10:524, 10:598-601 |
| F-13 | Batch and forecast add amounts of different currencies and compare them with one balance; the bank balance is not reduced by postings unless the bank equals the configured cash detail. | 10:537, 10:415-431, 07:18760 |
| F-14 | Printed payment order looks up the submission with a wrong key, so the approval chain section is empty. | 10:689, 07:23531 |
| F-15 | Line-level balance ignores a single-path payment (`payLineLeft` = full amount while `payLeft` = 0); display only. | 10:60-69 |
| F-16 | Hold overwrites the due date; unhold does not restore it. Split / hold handlers check only read-only mode, not approver or state. | 10:341-356 |
| F-17 | Supplier bank details unprotected (§4.2). | 08:7938, 08:7986 |
| F-18 | Rates: thresholds, commitment and fee use today's rate; costs use dated rate; a commitment in foreign currency drifts from its payments. | §3.8 |
| F-19 | Numbers from "max + 1" per project; voucher series restarts per project and per Jalali year. | 07:23836, 10:510-517 |
| F-20 | Accounting is cash-basis for purchases: expense at payment, no payable or accrual at receipt or invoice. | 07:18783-18791 |
| F-21 | Hard-coded: cut-over date for lot mode, T = 2, 30 % low-price rule, 7-day late rule, category names. | 08:8218-8219, 08:8334, 10:783 |

---

## 8. Proposed golden-master scenario

Console IIFE, synthetic build, a project open. Globals that must exist: `S` (`S.P`, `S.wf`, `S.vnd`), `prcEval`, `poAmt`, `grnQty`, `invQty`, `invMatch`, `invAmt`, `invSt`, `prqState`, `cbsCalc`, `cplStat`, `WF_SUBJ`, `wfCondOk`, and from 10-parmis-pay `pschOf`, `payPaid`, `payLeft`, `payLineLeft`, `pschLineSt`, `pschPayable`, `paySrcOf`, `payObligTotal`, `payDueLines`, `payForecast`. Scoring runs on a fictional project object and touches nothing. The rest swaps seven lists on `S.P`, `prqState` and `S.wf._q` in memory and restores them; nothing is saved. All amounts are explicit `IRR`, so the project currency does not matter. Dates are 2020 and 2099 to stay stable.

```js
/* Procurement and purchase-to-pay: offer scoring, lot basket, three-way match,
   remaining commitment, payment lines, pipeline forecast, route conditions.
   Fictional data; lists swapped in memory and restored; nothing is saved. */
(() => {
  const r2 = v => Math.round(v * 100) / 100;
  const FP = { info: { currency: 'IRR' }, qty: [], pit: [], prc: { cfg: { minQ: 3 }, r: {},
    vnd: [{ id: 'vA', n: 'GM A' }, { id: 'vB', n: 'GM B' }, { id: 'vC', n: 'GM C' }, { id: 'vD', n: 'GM D' }] } };
  const it = { id: 'gmI1', no: 'P-01', ti: 'GM cable' };
  const q = (id, v, p, o) => Object.assign({ id, v, tc: 'ok', cur: 'IRR', lp: p }, o);
  const r1 = { spec: { L: [{ id: 'L1', d: 'Cable', qty: 100, u: 'm' }] }, rfq: [], sub: {}, dec: {},
    ev: { w: { p: 60, d: 15, w: 10, v: 15 }, m: 3, vat: 10, vatC: true, retD: 90 },
    quo: [q('qA', 'vA', { L1: 1000 }, { vat: 'ex', dlv: 30, war: 12, vr: 4 }),
          q('qB', 'vB', { L1: 1045 }, { vat: 'in', dlv: 60, war: 24, vr: 5 }),
          q('qC', 'vC', { L1: 900 }, { adv: 100, dlv: 30, tr: 1300, war: 12, vr: 3 }),
          q('qD', 'vD', { L1: 800 }, { tc: 'no' })] };
  const ev1 = r => { const E = prcEval(FP, it, r); return { mode: E.mode, win: E.win && E.win.id, lot: E.lw.L1.w.id,
    excl: E.Q.filter(x => x.excl).map(x => x.id),
    q: E.E.map(x => [x.id, r2(x.eq), r2(x.f), r2(E.sc.get(x.id).t), E.rank.get(x.id)]) }; };
  const A = { w60: ev1(r1) }; r1.ev.w = { p: 100, d: 0, w: 0, v: 0 }; A.w100 = ev1(r1);
  const r2l = { spec: { L: [{ id: 'L1', d: 'a', qty: 10, u: 'm' }, { id: 'L2', d: 'b', qty: 10, u: 'm' }] },
    rfq: [], sub: {}, dec: {}, ev: {}, quo: [q('qX', 'vA', { L1: 100, L2: 200 }), q('qY', 'vB', { L1: 90, L2: 220 })] };
  const ev2 = () => { const E = prcEval(FP, it, r2l), p = E.pick; return { mode: E.mode, T: E.T, win: E.win.id,
    sc: [r2(E.sc.get('qX').t), r2(E.sc.get('qY').t)], pick: [p.k, p.n, r2(p.eq), r2(p.t), r2(p.adj), p.aw] }; };
  const B = { t2: ev2() }; r2l.ev.sth = 5; B.t5 = ev2();

  const P = S.P, K = ['po', 'grn', 'inv', 'prq', 'cmt', 'costs', 'cbs'], keep = {}, ps = prqState, wq = S.wf._q;
  K.forEach(k => { keep[k] = P[k]; });
  try {
    P.cbs = []; prqState = x => x.cx ? 'cx' : x.paid ? 'paid' : (x._st || 'draft');
    const o = { id: 'gmPO', no: 'PO-901', vid: 'gmV', cur: 'IRR', cmt: 'gmCM',
      items: [{ item: 'Cable', qty: 100, unit: 'm', up: 1000 }, { item: 'Lug', qty: 50, unit: 'pc', up: 200 }] };
    P.po = [o];
    P.grn = [{ id: 'gmG1', po: 'gmPO', lines: [{ i: 0, qty: 60, acc: 55, rej: 5 }, { i: 1, qty: 50, acc: 50, rej: 0 }] }];
    const iv = (id, cur, vid, lines, tax) => ({ id, po: 'gmPO', vid, vno: id, cur, tax, lines });
    P.inv = [iv('gmV1', 'IRR', 'gmV', [{ i: 0, qty: 55, up: 1000 }, { i: 1, qty: 50, up: 200 }], 6500),
             iv('gmV2', 'IRR', 'gmV', [{ i: 0, qty: 5, up: 1001 }], 0),
             iv('gmV3', 'USD', 'gmW', [{ i: 5, qty: 1, up: 1 }], 0)];
    const rq = (id, amt, x) => Object.assign({ id, inv: 'gmV1', po: 'gmPO', cmt: 'gmCM', vid: '', payee: 'GM', amt, cur: 'IRR', due: '' }, x);
    const q1 = rq('gmQ1', 30000, { paid: { date: '2020-01-10', ref: 'B1' } });
    const q2 = rq('gmQ2', 20000, { _st: 'apr', pays: [{ line: 'a', amt: 5000 }],
      sch: [{ i: 'a', amt: 12000, date: '2020-01-01', prio: 'u' }, { i: 'b', amt: 8000, date: '2099-01-01', prio: 'n', hold: { why: 'x' } }] });
    P.prq = [q1, q2, rq('gmQ3', 99999, { cx: {} }), rq('gmQ4', 4000, { _st: 'sub', inv: '', po: '', cmt: '' }), rq('gmQ6', 7000, { _st: 'rej' })];
    P.cmt = [{ id: 'gmCM', type: 'po', st: 'open', amount: 110000, po: 'gmPO', cbs: '' }];
    P.costs = [{ id: 'gmC1', date: '2020-01-10', amount: 30000, cmt: 'gmCM', prq: 'gmQ1', src: 'prq' },
               { id: 'gmC2', date: '2020-01-12', amount: 5000, prq: 'gmQ2', src: 'prq', cc: 'd' }];
    const st = invSt(P.inv[0]), cs = cplStat(P.cmt[0]), F = payForecast(30), v = WF_SUBJ.pay.val(q2);
    const C = { po: poAmt(o), grn: [grnQty(o, 0), grnQty(o, 1)], inv1: invAmt(P.inv[0]),
      match: P.inv.map(x => { const M = invMatch(x); return [M.ok, M.diffs.length]; }), cumQ: invQty(o, 0, 'gmV2'),
      st: { ok: st.ok, ex: st.ex, paid: st.paid, req: st.req }, left: invAmt(P.inv[0]) - st.req,
      cmt: { paid: cbsCalc().paidBy.get('gmCM'), tot: cs.tot, rem: cs.rem, free: cs.free } };
    const D = { q1: [payPaid(q1), payLeft(q1), payLineLeft(q1, pschOf(q1)[0])], q2: [payPaid(q2), payLeft(q2)],
      lines: pschOf(q2).map(L => [L.i, payLineLeft(q2, L), pschLineSt(q2, L)[0], pschPayable(q2, L)]),
      due: payDueLines().map(x => [x.q.id, x.i, x.amt, x.ok, x.late, !!x.hold]),
      fc: [F.sum, F.n, F.late, F.lateN, F.hold, F.holdN, F.noD], src: paySrcOf(q2),
      oblig: payObligTotal(q2), val: [v.amt, v.amTot, v.amLine, v.k] };
    const A1 = { th: { A: 100000 } }, c = { f: 'amt', op: 'ge', th: 'A' };
    const W = { ge: wfCondOk(c, { amt: 110000 }, A1), lt: wfCondOk(c, { amt: 20000 }, A1), unset: wfCondOk(c, { amt: 1 }, {}),
      nsc: wfCondOk({ f: 'nsc' }, { k: 'sc' }, {}), sc: wfCondOk({ f: 'sc' }, { k: '' }, {}), scA: wfCondOk({ f: 'scA' }, { k: '', amt: 1 }, A1) };
    return JSON.stringify({ A, B, C, D, W }, null, 1);
  } finally { prqState = ps; S.wf._q = wq; K.forEach(k => { if (keep[k] === undefined) delete P[k]; else P[k] = keep[k]; }); }
})()
```

Expected values, derived by hand from the formulas in §3 (arithmetic re-checked independently, not by running legacy code):

- **A.w60** — rows are `[id, equalised price, payment factor, total, rank]` = `['qA', 100000, 1, 88.4, 3]`, `['qB', 95000, 1, 91.87, 1]`, `['qC', 94000, 1.03, 89, 2]`; `excl` = `['qD']`. Equalised price: A 100 × 1000 = 100 000; B 104 500 / 1.1 = 95 000; C 90 000 × 1.03 + 1 300 = 94 000 (factor 1.03 = 100 % advance for 30 days at 3 %); D excluded (technical). Scores: A (94×60 + 100×15 + 50×10 + 80×15)/100 = **88.4**; B (98.9474×60 + 50×15 + 100×10 + 100×15)/100 = **91.87**; C (100×60 + 100×15 + 50×10 + 60×15)/100 = **89**. Rank B, C, A; overall winner `qB`; cheapest lot offer `qC` (92 700, transport excluded); mode `one`.
- **A.w100** — price only: totals 94, 98.95, 100; winner `qC`.
- **B.t2** — `T` 2, `sc` [96.67, 93.55]. Lot scores: L1 X 90, Y 100; L2 X 100, Y 90.91. X alone (1000×90 + 2000×100)/3000 = **96.67**; Y alone 290 000/3100 = **93.55**; basket L1→Y, L2→X scores 100 with 2 vendors, adjusted 100 − 2 = **98** → pick `['lot', 2, 2900, 100, 98, {L1:'qY', L2:'qX'}]`; `win` = `qX`.
- **B.t5** — `T` 5, same `sc` and `win`; adjusted basket 95 < 96.67 → pick `['one', 1, 3000, 96.67, 96.67, {L1:'qX', L2:'qX'}]`.
- **C** — `po` 110 000; `grn` [{q:60, acc:55}, {q:50, acc:50}]; `inv1` 55 000 + 10 000 + 6 500 = 71 500; `match` [[true,0], [false,2], [false,3]] (invoice 2: price 1001 > 1000 and cumulative 60 > accepted 55; invoice 3: currency, supplier, line outside PO); `cumQ` 60; `st` {ok:true, ex:false, paid:30 000, req:50 000}; `left` 21 500; `cmt` {paid:30 000, tot:110 000, rem:80 000, free:80 000} — 35 000 was actually paid; the 5 000 row has no `cmt`, as the batch path writes it (F-04).
- **D** — `q1` [30 000, 0, 30 000] (third value is F-15); `q2` [5 000, 15 000]; `lines` [['a', 7 000, 'late', true], ['b', 8 000, 'hold', false]]; `due` [['gmQ2','a',7000,true,true,false], ['gmQ2','b',8000,false,false,true]]; `fc` [7000, 1, 7000, 1, 8000, 1, 4000]; `src` 'po'; `oblig` 110 000; `val` [110 000, 110 000, 20 000, ''].
- **W** — `ge` true, `lt` false, `unset` true; `nsc`, `sc`, `scA` all **true** by code reading (F-02). If the run returns false for these three, the 07:28576 wrapper is live and F-02 must be withdrawn.

Worth capturing later: partial then single posting on one request (F-06), an "all or none" offer, an offer in a foreign currency with an evaluation rate, a held line reaching its review date, `prcFeeLines` with a lot award, `cfCalc` with plan rows.

---

## Open questions

1. Is `WF_OWN_ONLY` still true in production, and was it meant as temporary (the comment at 08:1860-1861 says so)?
2. F-02 and F-03 are from code reading; they need one console check each before entering the deviation register.
3. Which posting path does finance use in practice, and are there requests already paid partly by batch and then in full (F-06)?
4. Are chain A (procurement file) and chain B (PR / PO / GRN / invoice) both in use, or is chain B unused on real projects where the employer buys?
5. Should the new product keep cash-basis purchase costs, or book a payable at receipt / invoice (F-20)?
6. Is the supplier bank block used for real payments outside the system?
7. Target behaviour for PO change after approval: freeze the approved version for matching, or re-approve before any receipt?
8. Technical evaluation report and commission form (08:6355-6767) were located, not analysed.
