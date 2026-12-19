/* Work fronts WF-1a, development only, synthetic data only: crews, work packages, scope cells, readiness constraints,
   release (blocked, at risk by another), suspension and resumption, move with the 120% reason, split, close — with the
   real domain rules (@pax/domain work-fronts.ts). The role is switched with POST /__e2e/wf/role {role: 'planner' |
   'manager'} (the planner plans; the site manager also decides a risk). Reset: POST /__e2e/wf/reset. */
import { createHash } from 'node:crypto';
import { dom } from './mock-incident-scenario.mjs';

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const W1 = 'wi-1';
let S; let seq;
const nid = (p) => `${p}-${(++seq).toString().padStart(4, '0')}`;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, issues = []) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: issues.map((m) => ({ path: 'package', message: m })) }];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
const me = () => (S.role === 'manager' ? 'u-manager' : 'u-planner');
const cell = (k) => ({ workItemId: W1, componentId: null, placeKey: k, cellKey: `${W1}|-|${k}`, estMh: 14 });
function fresh() {
  seq = 0;
  S = { role: 'planner',
    crews: [{ id: 'cr-1', code: 'C1', name: 'اکیپ کابل ۱', discipline: 'electrical', members: 6, weekHours: 44, availability: 0.85, version: 1 }],
    packages: [
      { id: 'wp-1', projectId: P1, code: 'WF-0001', title: 'کابل‌کشی واحد ۱۰۰، مسیر ۱', discipline: 'electrical', crewId: 'cr-1', weekStart: today(), status: 'preparing', suspended: false, suspendedReason: null, atRisk: false, estMh: 280, rev: 1, version: 1, riskRequestedBy: null, riskReason: null,
        cells: Array.from({ length: 20 }, (_, i) => cell(`C${i + 1}`)) },
      { id: 'wp-2', projectId: P1, code: 'WF-0002', title: 'سینی‌کشی ردیف ۳', discipline: 'electrical', crewId: 'cr-1', weekStart: today(), status: 'released', suspended: false, suspendedReason: null, atRisk: false, estMh: 60, rev: 2, version: 3, riskRequestedBy: null, riskReason: null, cells: [cell('T3')] },
    ],
    /* WF-1c (§9.7): five packages released for the week before last; four closed complete in it, one with "materials" */
    norms: [], cables: [], revisions: [], cutPlans: [], cutDone: [], cableSettings: null, cableDone: {}, cableTests: {}, pipe: { classes: [], lines: [], welders: [], welds: [], revisions: [], settings: { weldComponentId: null, continuityMonths: 6 }, ndt: [], packs: [], procs: [], bolting: [], joints: [], bondMethods: [], bonds: [], pieces: [{ serial: 'SP-1', quality: 'released', heatKnown: true, makerKnown: true, certified: true, heat: 'ACME H-1' }, { serial: 'SP-2', quality: 'released', heatKnown: true, makerKnown: true, certified: true, heat: 'ACME H-1' }, { serial: 'SP-3', quality: 'hold', heatKnown: true, makerKnown: true, certified: false, heat: 'ACME H-2' }] }, steel: { parts: [], rev: 0, settings: null, plans: [] }, model: { url: null, links: {} }, learnedSamples: [],
    past: ['a', 'b', 'c', 'd', 'e'].map((x, i) => ({ id: `wp-past-${x}`, weekStart: addDays(today(), -14), closedOn: addDays(today(), -12), complete: i < 4, missReason: i < 4 ? null : 'materials' })),
    constraints: [{ id: 'k-1', packageId: 'wp-1', kind: 'scaffold', title: 'داربست مسیر ۵', source: 'manual', mandatory: true, alwaysBlocking: false, state: 'manual-unconfirmed', evidence: null, validUntil: null, cells: [`${W1}|-|C7`, `${W1}|-|C15`], version: 1 }],
  };
}
fresh();
const pwhtProcs = () => { const seen = new Set(); return [...S.pipe.procs].reverse().filter((x) => !seen.has(x.code) && seen.add(x.code)); };
const domC = (c) => ({ id: c.id, kind: c.kind, mandatory: c.mandatory, green: c.state === 'green', state: c.state, alwaysBlocking: c.alwaysBlocking, cells: c.cells });
const consOf = (p) => S.constraints.filter((c) => c.packageId === p.id);
/* WF-1 quality: the cable work's parts (tray inspection is a hold point before pulling), the tray accepted on C1-C10 */
/* WF-3d: the cable work's steps in order (the parts of wi-3): pull, gland, termination, insulation test */
const STEPS = [{ id: 'st-pul', code: 'PUL', name: 'Pull', seq: 1 }, { id: 'st-gld', code: 'GLD', name: 'Gland', seq: 2 }, { id: 'st-trm', code: 'TRM', name: 'Termination', seq: 3 }, { id: 'st-ins', code: 'INS', name: 'Insulation test', seq: 4 }];
const PARTS = [{ id: 'pt-tray', code: 'TRY', holdPoint: true }, { id: 'pt-pull', code: 'PUL', holdPoint: false }];
const ACCEPTED = new Set(Array.from({ length: 10 }, (_, i) => `pt-tray|C${i + 1}`));
/* WF-1b: the project's drawings as engineering would give them (constructionSet), judged by the domain's drawingsVerdict */
const DOCS = [{ number: 'E-2104', title: 'Cable schedule unit 100', usable: true, reason: null }, { number: 'E-2105', title: 'Tray layout unit 100', usable: false, reason: 'awaiting-client' }];
/* WF-4a: the last weld of each welder per process, from the recorded welds only */
const lastWelds = () => { const out = {}; for (const w of S.pipe.welds) if (w.state === 'welded') for (const x of w.welders) { const m = (out[x.stamp] ??= {}); if (!m[x.process] || m[x.process] < w.weldedOn) m[x.process] = w.weldedOn; } return out; };
/* WF-4b: the lots (class, root welder, kind) of the recorded welds, and the picks the rules call for */
const pipeLots = () => { const out = new Map(); for (const w of S.pipe.welds.filter((x) => x.active && x.state !== 'planned')) { const c = S.pipe.classes.find((k) => k.code === S.pipe.lines.find((l) => l.line === w.line)?.classCode); const st = w.welders[0]?.stamp; if (!c || !st) continue;
  const kind = w.type === 'BW' ? 'BW' : 'OT'; const lot = `${c.code}|${st}|${kind}`; const x = out.get(lot) ?? { lot, cls: c.code, stamp: st, kind, pct: (kind === 'BW' ? c.ndtBw : c.ndtOther) ?? 0, tags: [] }; x.tags.push(w.tag); out.set(lot, x); } return out; };
const ndtPick = (only) => { const added = []; for (const l of pipeLots().values()) { if (only && l.lot !== only) continue;
  const sel = dom.ndtSelect(l.lot, l.pct, l.tags, S.pipe.ndt.filter((r) => r.lot === l.lot && r.reason !== 'repair').map((r) => ({ tag: r.tag, reason: r.reason, for: r.for, result: r.result })));
  for (const p of sel.picks) { S.pipe.ndt.push({ id: nid('nd'), tag: p.tag, lot: l.lot, reason: p.reason, for: p.for ?? null, result: null, reportRef: null, testedOn: null, replacedFrom: null, replaceReason: null }); added.push({ ...p, lot: l.lot }); } } return added; };
/* AUD-RD #26: flange joints with the real rules (boltEvidence, boltPositions, jointsOpen) */
const boltProcs = () => { const seen = new Set(); return [...S.pipe.bolting].reverse().filter((x) => !seen.has(x.code) && seen.add(x.code)); };
const evOf = (j, c) => dom.boltEvidence(dom.boltPositions(j.bolts), c.readings.map((r) => ({ ...r, quantity: c.procedure.quantity })), c.procedure, c.procedure.finalPass);
const jointsOpenOf = (lines) => dom.jointsOpen(S.pipe.joints.filter((j) => lines.includes(j.line)).map((j) => { const l = j.cycles[j.cycles.length - 1]; return { ref: j.ref, config: l?.config ?? null, accepted: l?.state === 'accepted' }; }));
const jointView = (j) => ({ ...j, cycles: j.cycles.map((c) => ({ ...c, submittedByMe: c.submittedBy === me(), evidence: evOf(j, c) })) });
const cycleById = (id) => { for (const j of S.pipe.joints) { const c = j.cycles.find((x) => x.id === id); if (c) return { j, c }; } return {}; };
/* AUD-RD #29 (D3): a weld's heat-treatment need with the real rule (pwhtRequirement) and its class's threshold and hardness */
const classOf = (w) => S.pipe.classes.find((c) => c.code === S.pipe.lines.find((l) => l.line === w.line)?.classCode);
const needOf = (w) => { const c = classOf(w); return { ...dom.pwhtRequirement({ decision: w.pwhtDecision ?? null, flag: !!w.pwht, thicknessMm: w.thickness ?? null, classFromMm: c?.pwhtMm ?? null }), hardnessMax: c?.hardnessMax ?? null, hardnessScale: c?.hardnessScale ?? null }; };
/* AUD-RD #46: bonded joints with the real rules (mixWindow, kitIssues, reviewTrace, acceptedJoints) */
const bondMethods = () => { const seen = new Set(); return [...S.pipe.bondMethods].reverse().filter((x) => !seen.has(x.code) && seen.add(x.code)); };
/* WF-4c: a pack's readiness from its lines' welds (no parts in this mock), its examinations and heat treatment */
const packView = (p) => { const welds = S.pipe.welds.filter((w) => w.active && p.lines.includes(w.line)); const cls = p.lines.map((l) => S.pipe.classes.find((c) => c.code === S.pipe.lines.find((x) => x.line === l)?.classCode)).filter(Boolean);
  const rd = dom.packReadiness(welds.map((w) => ({ tag: w.tag, state: w.state, missing: [], ndtOpen: S.pipe.ndt.some((r) => r.tag === w.tag && !r.result), pwhtNeeded: needOf(w).need === 'required', pwhtUndecided: needOf(w).need === 'unknown', pwhtDone: !!w.pwhtOn })), 0);
  const items = p.items ?? []; const rel = dom.packRelease(p.state === 'released' ? 'passed' : p.state, items.map((i) => ({ ref: i.ref, reinstated: !!i.reinstatedOn, verified: !!i.verifiedOn })));
  return { id: p.id, code: p.code, lines: p.lines, state: p.state, welds: welds.length, ...rd, testBar: cls[0]?.testBar ?? null, holdMin: cls[0]?.holdMin ?? null, test: p.test, attempts: p.attempts ?? [], items, release: rel, jointsOpen: p.state === 'released' ? [] : jointsOpenOf(p.lines) }; };
/* WF-4d: the plan of the current cut list by section and grade */
const steelPlan = () => { const st = { kerf: 3, minRemnant: 500, barLength: 12000, sheetW: 6000, sheetH: 2000, plateKerf: 4, set: false, ...(S.steel.settings ? { ...S.steel.settings, set: true } : {}) };
  const groups = new Map(); for (const r of S.steel.parts) { const k = `${r.kind}|${r.section}${r.grade ? ` ${r.grade}` : ''}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const out = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([k, rs]) => { const [kind, key] = k.split('|'); const ex = rs.flatMap((r) => Array.from({ length: r.qty }, (_, i) => ({ r, mark: r.qty > 1 ? `${r.mark}#${i + 1}` : r.mark })));
    /* RD-1: the weight from the shared reference, as the service does */
    if (kind === 'profile') { const plan = dom.planBars(ex.map((x) => ({ mark: x.mark, length: x.r.length })), [], st.barLength, { kerf: st.kerf, minRemnant: st.minRemnant }); const c = dom.parseDesignation(rs[0].section); const per = c.length === 1 ? dom.kgPerMetre(c[0].subject) : null;
      const net = rs.reduce((t, r) => t + r.length * r.qty, 0) / 1000; return { kind, key, ...plan, weight: { perUnit: per, label: c[0]?.label ?? null, issue: per ? null : c.length ? 'ambiguous' : 'unknown', candidates: c.length > 1 ? c.map((x) => x.label) : [], kgNet: per ? Math.round(net * Number(per) * 10) / 10 : null, kgBuy: per ? Math.round(plan.opened * st.barLength / 1000 * Number(per) * 10) / 10 : null } }; }
    const plan = dom.planPlates(ex.map((x) => ({ mark: x.mark, w: x.r.w, h: x.r.h })), [], { w: st.sheetW, h: st.sheetH }, st.plateKerf); const m = /^(?:PL|ورق)\s*-?\s*(\d+(?:\.\d+)?)/i.exec(rs[0].section); const per = m ? dom.kgPerSquareMetre({ kind: 'plate', t: Number(m[1]) }) : null;
    const net = rs.reduce((t, r) => t + r.w * r.h / 1e6 * r.qty, 0); return { kind, key, ...plan, weight: { perUnit: per, label: m ? `PL ${m[1]}` : null, issue: per ? null : 'unknown', candidates: [], kgNet: per ? Math.round(net * Number(per) * 10) / 10 : null, kgBuy: per ? Math.round(plan.opened * st.sheetW * st.sheetH / 1e6 * Number(per) * 10) / 10 : null } }; });
  const kgBuy = out.every((g) => g.weight.kgBuy !== null) ? Math.round(out.reduce((t, g) => t + g.weight.kgBuy, 0) * 10) / 10 : null;
  return { groups: out, buy: dom.stockToBuy(out.map((g) => ({ key: `${g.kind}:${g.key}`, opened: g.opened }))), kgBuy, settings: st }; };
const capacity = (c) => dom.crewCapacity(c.members, c.weekHours, c.availability);
const view = (p) => { const r = dom.packageReadiness(consOf(p).map(domC), p.weekStart ?? today(), today());
  const { cells, ...rest } = p; return { ...rest, cells: cells.length, ready: r.ready, openConstraints: r.blocking.length, lateConstraints: r.late.length }; };
const evaluate = (p) => {
  for (const c of consOf(p)) if (c.source === 'manual' && c.state !== 'not-applicable') c.state = dom.manualState({ confirmed: c.state === 'green' || c.state === 'red', validUntil: c.validUntil }, today()) === 'red' ? 'red' : c.state;
  const cs = consOf(p).map(domC);
  if (!p.suspended && dom.mustSuspend(p.status, cs)) { p.suspended = true; p.suspendedCause = 'auto'; p.suspendedReason = consOf(p).find((c) => c.mandatory && !dom.isMet(domC(c)))?.title ?? null; p.version += 1; }
  else if (dom.autoResume({ suspended: p.suspended, cause: p.suspendedCause ?? null, atRisk: p.atRisk, constraints: cs })) { p.suspended = false; p.suspendedReason = null; p.version += 1; }
};
const held = (p) => S.packages.filter((x) => x.id !== p.id && dom.HOLDS_SCOPE.includes(x.status)).flatMap((x) => x.cells.map((c) => ({ packageId: x.code, cell: { workItemId: c.workItemId, componentId: c.componentId, key: c.placeKey } })));

const plansOf = () => dom.packagePlans(S.past, today());
const ppcKpi = () => { const r = dom.ppc(plansOf()); return { last: r.last, lastWeek: r.weeks.at(-1)?.weekStart ?? null, average: r.average, reasons: r.reasons.slice(0, 3) }; };

export function workFrontsRoutes() {
  return [
    ['POST', /^\/__e2e\/wf\/reset$/, () => { fresh(); return [204, null]; }],
    ['POST', /^\/__e2e\/wf\/role$/, (u, raw) => { S.role = body(raw).role; return [204, null]; }],
    ['GET', /^\/site\/projects\/[^/]+\/work-fronts(\?|$)/, () => [200, { crews: S.crews.map((c) => ({ ...c, capacity: capacity(c) })), packages: S.packages.filter((p) => !['closed', 'cancelled'].includes(p.status)).map(view),
      backlog: [{ discipline: 'electrical', ...dom.readyBacklog(S.packages.filter((p) => ['released', 'in-progress'].includes(p.status)).map((p) => p.estMh ?? 0), S.crews.map(capacity)) }],
      kpi: { ppc: ppcKpi(), atRisk: S.packages.filter((p) => p.atRisk).length, suspended: S.packages.filter((p) => p.suspended).length, lateConstraints: S.packages.map(view).reduce((t, p) => t + p.lateConstraints, 0), riskPending: S.packages.filter((p) => p.status === 'risk-pending').length },
      today: today(), can: { plan: true, risk: S.role === 'manager' } }]],
    ['POST', /^\/site\/projects\/[^/]+\/crews$/, (u, raw) => { const b = body(raw); const c = { id: nid('cr'), code: b.code.toUpperCase(), name: b.name, discipline: b.discipline ?? null, members: b.members, weekHours: b.weekHours ?? 44, availability: b.availability ?? 0.85, version: 1 }; S.crews.push(c); return [201, { id: c.id }]; }],
    ['POST', /^\/site\/projects\/[^/]+\/work-packages$/, (u, raw) => { const b = body(raw); const p = { id: nid('wp'), projectId: P1, code: `WF-${String(S.packages.length + 1).padStart(4, '0')}`, title: b.title, discipline: b.discipline ?? null, crewId: b.crewId ?? null, weekStart: b.weekStart ?? null, status: 'preparing', suspended: false, suspendedReason: null, atRisk: false, estMh: b.estMh ?? null, rev: 1, version: 1, riskRequestedBy: null, riskReason: null, cells: [] }; S.packages.push(p); return [201, { id: p.id, code: p.code }]; }],
    ['GET', /^\/site\/work-packages\/[^/]+$/, (u) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); if (!p) return problem(404, 'not-found', 'Not found');
      const r = dom.packageReadiness(consOf(p).map(domC), p.weekStart ?? today(), today());
      return [200, { package: (({ cells, ...rest }) => rest)(p), cells: p.cells.map((c, i) => ({ id: `c${i}`, ...c })), constraints: consOf(p).map((c) => { const row = r.rows.find((x) => x.id === c.id); return { ...c, due: row.due, late: row.late }; }), ready: r.ready, today: today(), can: { plan: true, risk: S.role === 'manager' }, sources: { eng: true, sched: true, qc: true }, productivity: p.id === 'wp-2' ? dom.packageProductivity([{ date: addDays(today(), -2), lines: [{ hours: 8, people: 6 }], cells: 4, mine: 4 }, { date: addDays(today(), -1), lines: [{ hours: 5, people: 2 }], cells: 4, mine: 2 }], 14) : null, print: { project: { code: 'A', name: 'برج مسکونی الف', legalEntityId: null }, crew: (({ code, name, members }) => ({ code, name, members }))(S.crews.find((x) => x.id === p.crewId) ?? { code: null, name: null, members: 0 }), works: [{ id: W1, number: 'EL-310', title: 'کابل‌کشی قدرت', unit: 'm' }], releasedAt: p.status === 'released' ? `${today()}T06:30:00Z` : null } }]; }],
    ['GET', /^\/site\/projects\/[^/]+\/work-fronts\/documents$/, () => [200, { items: DOCS.map((d) => ({ ...d, discipline: 'EL' })) }]],
    ['PUT', /^\/site\/work-packages\/[^/]+\/scope$/, (u, raw) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); const b = body(raw); if (p.status !== 'preparing') return problem(409, 'invalid-state', 'Only while preparing', ['invalid-state']);
      p.cells = b.cells.map((c) => ({ workItemId: c.workItemId, componentId: c.componentId ?? null, placeKey: c.placeKey, cellKey: `${c.workItemId}|${c.componentId ?? '-'}|${c.placeKey}`, estMh: c.estMh ?? null })); p.estMh = p.cells.reduce((t, c) => t + (c.estMh ?? 0), 0) || p.estMh; p.version += 1; return [200, { cells: p.cells.length }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/constraints$/, (u, raw) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); const b = body(raw); const src = b.source ?? 'manual'; if (src === 'eng' && !(b.documents ?? []).length) return problem(400, 'validation', 'Name the drawings');
      const v = src === 'qc' ? dom.holdPointsVerdict(p.cells.map((c) => ({ componentId: 'pt-pull', placeId: c.placeKey, code: c.placeKey })), PARTS, ACCEPTED) : src === 'eng' ? dom.drawingsVerdict(b.documents, DOCS) : src === 'sched' ? dom.predecessorsVerdict(['a1'], [{ id: 'a1', code: 'T10', ready: false, blockedBy: ['T05'] }]) : null;
      const c = { id: nid('k'), packageId: p.id, kind: b.kind, title: b.title, source: src, documents: src === 'eng' ? b.documents : null, mandatory: b.mandatory !== false, alwaysBlocking: !!b.alwaysBlocking, state: v ? v.state : 'manual-unconfirmed', evidence: v ? { detail: v.detail } : null, validUntil: b.validUntil ?? null, cells: b.cells ?? null, version: 1 }; S.constraints.push(c); evaluate(p); return [201, { id: c.id }]; }],
    ['POST', /^\/site\/work-package-constraints\/[^/]+\/confirm$/, (u, raw) => { const c = S.constraints.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (c.source !== 'manual' && !b.notApplicable) return problem(409, 'from-source', 'Follows its source', ['from-source']);
      if (b.confirmed && !b.notApplicable && !(b.reference ?? '').trim()) return problem(400, 'validation', 'Confirm with its evidence');
      c.state = dom.manualState({ confirmed: b.confirmed, validUntil: b.validUntil ?? null, notApplicable: b.notApplicable }, today()); c.evidence = { reference: b.reference ?? null }; c.validUntil = b.validUntil ?? null; c.version += 1;
      evaluate(S.packages.find((x) => x.id === c.packageId)); return [200, { state: c.state }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/release$/, (u) => { const p = S.packages.find((x) => x.id === u.split('/')[3]);
      const issue = dom.releaseIssue({ constraints: consOf(p).map(domC), actor: me() }); if (issue) return problem(409, 'not-ready', 'A mandatory constraint is not met', [issue]);
      const clash = dom.scopeClashes(p.cells.map((c) => ({ workItemId: c.workItemId, componentId: c.componentId, key: c.placeKey })), held(p), null); if (clash.length) return problem(409, 'scope-taken', `Held by ${clash[0].packageId}`, ['scope-taken']);
      p.status = 'released'; p.rev += 1; p.version += 1; return [200, { status: 'released' }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/risk$/, (u, raw) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      const issue = dom.releaseIssue({ constraints: consOf(p).map(domC), atRisk: { reason: b.reason, approver: '__pending__' }, actor: me() });
      if (issue === 'always-blocking') return problem(409, 'always-blocking', 'Never released, not even at risk', ['always-blocking']);
      if (issue === 'reason') return problem(400, 'validation', 'Give the reason for the risk (at least 20 characters)');
      p.status = 'risk-pending'; p.riskReason = b.reason; p.riskRequestedBy = me(); p.version += 1; return [200, { status: 'risk-pending' }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/risk\/decide$/, (u, raw) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (S.role !== 'manager' || p.riskRequestedBy === me()) return problem(403, 'permission-denied', 'Who asked does not decide');
      if (!b.approve) { p.status = 'preparing'; p.riskReason = null; p.version += 1; return [200, { status: 'preparing' }]; }
      p.status = 'released'; p.atRisk = true; p.rev += 1; p.version += 1; return [200, { status: 'released' }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/resume$/, (u) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); if (consOf(p).some((c) => c.mandatory && !dom.isMet(domC(c)))) return problem(409, 'not-ready', 'Still not met', ['not-ready']); p.suspended = false; p.version += 1; return [200, { status: p.status }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/move$/, (u, raw) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (b.crewId && b.weekStart) { const crew = S.crews.find((c) => c.id === b.crewId); const others = S.packages.filter((x) => x.id !== p.id && x.crewId === crew.id && x.weekStart === b.weekStart && !['closed', 'cancelled'].includes(x.status)).map((x) => x.estMh ?? 0);
        const load = dom.crewLoad([...others, p.estMh ?? 0], capacity(crew)); if (load.band === 'red' && (b.overCapacityReason ?? '').trim().length < 10) return problem(409, 'over-capacity', `The crew's week would be at ${load.percent}%`, ['over-capacity']); }
      p.crewId = b.crewId; p.weekStart = b.weekStart; if (dom.HOLDS_SCOPE.includes(p.status)) p.rev += 1; p.version += 1; return [200, { load: null }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/split$/, (u) => { const p = S.packages.find((x) => x.id === u.split('/')[3]);
      const r = dom.splitBlocked(p.cells.map((c) => ({ workItemId: c.workItemId, componentId: c.componentId, key: c.placeKey })), consOf(p).map(domC));
      if (!r.blocked.length || !r.free.length) return problem(409, 'nothing-to-split', 'Nothing to split', ['nothing-to-split']);
      const keys = new Set(r.blocked.map((c) => dom.scopeCellKey(c))); const np = { ...p, id: nid('wp'), code: `${p.code}-B`, title: `${p.title} (B)`, cells: p.cells.filter((c) => keys.has(c.cellKey)), version: 1, rev: 1 };
      p.cells = p.cells.filter((c) => !keys.has(c.cellKey)); S.constraints.filter((c) => c.packageId === p.id && c.cells?.length && !dom.isMet(domC(c))).forEach((c) => { c.packageId = np.id; }); p.version += 1; S.packages.push(np);
      return [201, { id: np.id, code: np.code, kept: p.cells.length, moved: np.cells.length }]; }],
    /* §9.7: nothing is measured in the mock, so every cell is left: the reason is required (reason-needed) */
    ['POST', /^\/site\/work-packages\/[^/]+\/close$/, (u, raw) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (p.cells.length && !b.missReason) return [422, { type: 'https://pax/problems/reason-needed', title: 'Work is left', status: 422, slug: 'reason-needed', errors: [{ path: 'missReason', message: `${p.cells.length} cells left` }] }];
      p.status = 'closed'; p.version += 1; p.missReason = b.missReason ?? null; S.past.push({ id: p.id, weekStart: p.weekStart ?? today(), closedOn: today(), complete: !p.cells.length, missReason: p.missReason });
      return [200, { done: 0, left: p.cells.length, carried: null, complete: !p.cells.length }]; }],
    /* WF-3: the cable schedule of the tag work wi-3 and the cutting plan of wp-2 (§9.2: five cables on drums of 1000 and 600) */
    ['POST', /^\/site\/projects\/[^/]+\/cables\/import$/, (u, raw) => { const b = body(raw);
      const rows = b.rows.map((r, i) => ({ row: i + 2, tag: r.tag, from: r.from ?? null, to: r.to ?? null, size: r.size.toUpperCase(), route: r.route ?? null, design: r.design }));
      const issues = dom.checkSchedule(rows, { equipment: new Set(['MCC-1', 'P-101']), sizes: new Set(['CAB4X16']), routes: new Set(['T1', 'T2']), longestDrum: () => 1000 });
      const errs = issues.filter((x) => x.level === 'error');
      if (errs.length) return [422, { type: 'https://pax/problems/schedule-errors', title: `${errs.length} row(s) need attention`, status: 422, slug: 'schedule-errors', errors: errs.map((e) => ({ path: `row.${e.row}.${e.field}`, message: `${e.tag}:${e.code}` })) }];
      const rules = { ...dom.DEFAULT_CUT_RULES, slack: 0 };
      const before = S.cables.filter((c) => c.active);
      const diff = dom.diffSchedule(before.map((c, i) => ({ row: i, tag: c.tag, size: c.size, design: c.design })), rows, before.map((c) => ({ tag: c.tag, cut: c.actual })), rules);
      const revision = S.revisions.length + 1; const red = new Set(diff.changed.filter((c) => c.red).map((c) => c.tag));
      for (const r of rows) { const c = S.cables.find((x) => x.tag === r.tag); const v = { tag: r.tag, from: r.from, to: r.to, size: r.size, route: r.route, design: r.design, cutLength: dom.cutLength(r.design, rules), revision, active: true, state: c?.state ?? 'planned', red: red.has(r.tag), actual: c?.actual ?? null };
        if (c) Object.assign(c, v); else S.cables.push({ id: nid('cb'), ...v }); }
      for (const x of diff.removed) Object.assign(S.cables.find((c) => c.tag === x.tag), { active: false });
      const warnings = issues.filter((x) => x.level === 'warning');
      S.revisions.unshift({ revision, docRef: b.docRef ?? null, rows: rows.length, diff, warnings });
      return [201, { revision, diff, warnings }]; }],
    ['GET', /^\/site\/projects\/[^/]+\/cables\?/, () => [200, { items: [...S.cables].sort((a, b) => a.tag.localeCompare(b.tag)), revisions: S.revisions, rules: dom.DEFAULT_CUT_RULES, can: { plan: true, report: true },
      /* WF-3d: the cable work's parts are its steps; the test settings and each cable's steps done and latest test */
      settings: S.cableSettings ?? { testComponentId: null, rule: null, source: null }, steps: STEPS,
      progress: Object.fromEntries(S.cables.map((c) => [c.id, { done: (S.cableDone[c.tag] ?? []).map((k) => STEPS.find((x) => x.code === k).id), test: S.cableTests[c.tag] ?? null }])) }]],
    ['PUT', /^\/site\/projects\/[^/]+\/cables\/settings$/, (u, raw) => { const b = body(raw); S.cableSettings = { testComponentId: b.testComponentId, rule: { minMOhm: b.insulationMin, voltage: b.testVoltage }, source: b.source ?? null, instrumentRequired: !!b.instrumentRequired }; return [204, null]; }],
    /* the real rules: a test needs the cable cut and its earlier steps; the lowest reading against the project's limit */
    ['POST', /^\/site\/cables\/[^/]+\/tests$/, (u, raw) => { const b = body(raw); const c = S.cables.find((x) => x.id === u.split('/')[3]); const st = S.cableSettings;
      if (!st?.rule) return problem(409, 'no-test-rule', 'No rule');
      const done = new Set((S.cableDone[c.tag] ?? []).map((k) => STEPS.find((x) => x.code === k).id));
      const missing = dom.stepsBefore(STEPS, st.testComponentId).filter((x) => !done.has(x));
      const g = dom.testRecordGate({ cut: c.state !== 'planned', missing });
      if (g) return problem(409, g === 'not-cut' ? 'cable-not-cut' : 'cable-steps-missing', g);
      const v = dom.insulationVerdict(st.rule, { voltage: b.voltage, readings: b.readings, qualifiers: b.qualifiers ?? undefined });
      if (v.issue) return problem(422, v.issue === 'voltage' ? 'test-voltage' : 'test-readings', v.issue);
      /* AUD #19: the instrument by its equipment code (mock equipment: MEG-1 valid, MEG-OLD expired), its certificate on the day */
      const inst = (b.instrument ?? '').trim().toUpperCase(); const eq = { 'MEG-1': '2099-12-31', 'MEG-OLD': '2020-01-31' }[inst];
      if (!inst && st.instrumentRequired) return problem(422, 'instrument-required', 'No');
      if (inst && !eq && st.instrumentRequired) return problem(422, 'instrument-unknown', 'No');
      if (eq && dom.certState(eq, today()) === 'expired') return problem(409, 'instrument-expired', 'No');
      const result = v.result; S.cableTests[c.tag] = { result, lowest: v.lowest, limit: st.rule.minMOhm, voltage: b.voltage, on: today() };
      return [201, { id: nid('ct'), result, lowest: v.lowest, limit: st.rule.minMOhm, ncr: result !== 'fail' ? null : { workItemId: 'wi-3', componentId: st.testComponentId, tags: [c.tag], source: 'site', severity: 'major', title: `Insulation test failed: ${c.tag}`, requirement: st.source } }]; }],
    /* WF-4a: piping on the tag work wi-3 with the real rules (checkWeldList, diffWelds, qualCheck, diameterInches) */
    ['GET', /^\/site\/projects\/[^/]+\/piping$/, () => { const lw = lastWelds(); return [200, { classes: S.pipe.classes, lines: S.pipe.lines, can: { plan: true, report: true },
      welders: S.pipe.welders.map((w) => ({ ...w, lastWeld: lw[w.stamp] ?? {}, quals: w.quals.map((q) => ({ ...q, today: dom.qualCheck({ ...w, lastWeld: lw[w.stamp] ?? {} }, { process: q.process, material: q.material, size: q.sizeMin, on: today() }) })) })) }]; }],
    ['PUT', /^\/site\/projects\/[^/]+\/piping\/classes$/, (u, raw) => { const b = body(raw); const c = { id: `pc-${b.code}`, code: b.code.toUpperCase(), processes: b.processes.map((x) => x.toUpperCase()), material: b.material.toUpperCase(), ndtBw: b.ndtBw ?? null, ndtOther: null, ndtMethod: b.ndtMethod ?? null, testBar: b.testBar ?? null, pwhtMm: b.pwhtMm ?? null, hardnessMax: b.hardnessMax ?? null, hardnessScale: b.hardnessScale ?? null, source: b.source ?? null };
      S.pipe.classes = [...S.pipe.classes.filter((x) => x.code !== c.code), c]; return [200, { id: c.id }]; }],
    ['PUT', /^\/site\/projects\/[^/]+\/piping\/lines$/, (u, raw) => { const b = body(raw); const bad = b.rows.filter((r) => !S.pipe.classes.some((c) => c.code === r.classCode.toUpperCase()));
      if (bad.length) return [422, { type: 'https://pax/problems/unknown-class', title: 'Unknown class', status: 422, slug: 'unknown-class', errors: bad.map((r) => ({ path: 'rows', message: r.classCode })) }];
      for (const r of b.rows) S.pipe.lines = [...S.pipe.lines.filter((l) => l.line !== r.line), { line: r.line, classCode: r.classCode.toUpperCase(), system: r.system ?? null }]; return [200, { lines: b.rows.length }]; }],
    ['PUT', /^\/site\/projects\/[^/]+\/welders$/, (u, raw) => { const b = body(raw); const st = b.stamp.toUpperCase(); let w = S.pipe.welders.find((x) => x.stamp === st);
      if (!w) { w = { id: `wd-${st}`, stamp: st, name: b.name, active: true, quals: [] }; S.pipe.welders.push(w); } else w.name = b.name; return [200, { id: w.id }]; }],
    ['POST', /^\/site\/welders\/[^/]+\/quals$/, (u, raw) => { const b = body(raw); const w = S.pipe.welders.find((x) => x.id === u.split('/')[3]);
      const q = { id: nid('q'), process: b.process.toUpperCase(), material: b.material.toUpperCase(), sizeMin: b.sizeMin, sizeMax: b.sizeMax, testedOn: b.testedOn, suspended: false, certRef: b.certRef ?? null }; w.quals.push(q); return [200, { id: q.id }]; }],
    ['PUT', /^\/site\/projects\/[^/]+\/welds\/settings$/, (u, raw) => { const b = body(raw); S.pipe.settings = { weldComponentId: b.weldComponentId, continuityMonths: b.continuityMonths }; return [204, null]; }],
    ['POST', /^\/site\/projects\/[^/]+\/welds\/import$/, (u, raw) => { const b = body(raw);
      const rows = b.rows.map((r, i) => ({ row: i + 2, tag: r.tag, line: r.line, spool: r.spool, type: r.type, size: r.size, material: r.material.toUpperCase() }));
      const issues = dom.checkWeldList(rows, { lines: new Set(S.pipe.lines.map((l) => l.line)), spools: new Set() });
      const errors = issues.filter((x) => x.level === 'error');
      if (errors.length) return [422, { type: 'https://pax/problems/weld-list-errors', title: 'Weld list', status: 422, slug: 'weld-list-errors', errors: errors.map((e) => ({ path: `row.${e.row}.${e.field}`, message: `${e.tag}:${e.code}` })) }];
      const live = S.pipe.welds.filter((x) => x.active);
      const diff = dom.diffWelds(live.map((x) => ({ tag: x.tag, size: x.size, material: x.material, welded: x.state !== 'planned' })), rows);
      const revision = S.pipe.revisions.length + 1; const red = new Set(diff.changed.filter((c) => c.red).map((c) => c.tag));
      for (const r of rows) { const w = S.pipe.welds.find((x) => x.tag === r.tag); const v = { line: r.line, spool: r.spool ?? null, type: r.type, size: r.size, material: r.material, thickness: b.rows[r.row - 2].thickness ?? null, active: true, red: red.has(r.tag), revision };
        if (w) Object.assign(w, v); else S.pipe.welds.push({ id: `wl-${r.tag}`, tag: r.tag, state: 'planned', weldedOn: null, welders: [], pwht: !!b.rows[r.row - 2].pwht, pwhtOn: null, ...v }); }
      for (const x of diff.removed) Object.assign(S.pipe.welds.find((w) => w.tag === x.tag), { active: false });
      const warnings = issues.filter((x) => x.level === 'warning');
      S.pipe.revisions.unshift({ revision, docRef: b.docRef ?? null, diff, warnings }); return [201, { revision, diff, warnings }]; }],
    ['GET', /^\/site\/projects\/[^/]+\/welds\?/, () => { const items = [...S.pipe.welds].sort((a, b) => a.tag.localeCompare(b.tag)).map((w) => ({ ...w, pwhtNeed: needOf(w).need, ends: (w.ends ?? [null, null]).map((x) => { const pc = x ? S.pipe.pieces.find((y) => y.serial === x) : null; return pc ? { serial: pc.serial, quality: pc.quality, heat: pc.heat, certified: pc.certified } : null; }) })); const live = items.filter((x) => x.active);
      return [200, { items, revisions: S.pipe.revisions, di: dom.diameterInches(live.map((x) => ({ size: x.size, done: x.state !== 'planned' }))), settings: S.pipe.settings, can: { plan: true, report: true } }]; }],
    ['POST', /^\/site\/welds\/[^/]+\/record$/, (u, raw) => { const b = body(raw); const w = S.pipe.welds.find((x) => x.id === u.split('/')[3]);
      if (w.state !== 'planned') return problem(409, 'already-welded', 'Already');
      const cls = S.pipe.classes.find((c) => c.code === S.pipe.lines.find((l) => l.line === w.line)?.classCode);
      const off = b.welders.filter((x) => !(cls?.processes ?? []).includes(x.process));
      if (off.length) return problem(409, 'process-not-in-wps', 'Process');
      const lw = lastWelds();
      const bad = b.welders.map((x) => { const f = S.pipe.welders.find((y) => y.stamp === x.stamp); return dom.qualCheck(f ? { ...f, lastWeld: lw[f.stamp] ?? {} } : null, { process: x.process, material: w.material, size: w.size, on: today() }, S.pipe.settings.continuityMonths); }).filter(Boolean);
      if (bad.length) return problem(409, 'welder-not-qualified', bad.join());
      const named = b.welders.map((x) => ({ stamp: x.stamp, process: x.process, ...(x.lot ? { lot: x.lot } : {}), ...(x.readings ? { readings: x.readings, arcEnergy: dom.arcEnergy(x.readings) } : {}) }));
      if (named.some((x) => x.readings && x.arcEnergy === null)) return problem(422, 'readings', 'Readings');
      Object.assign(w, { state: 'welded', weldedOn: today(), welders: named }); return [200, { on: today(), welders: named }]; }],
    /* WF-4b: NDT by lot with the real rules (ndtSelect, repairRate) */
    ['GET', /^\/site\/projects\/[^/]+\/ndt\?/, () => { const ls = pipeLots();
      return [200, { lots: [...ls.values()].map((l) => ({ ...l, eligible: l.tags.length, quota: l.pct > 0 && l.tags.length ? Math.max(1, Math.ceil(l.tags.length * l.pct / 100 - 1e-9)) : 0, records: S.pipe.ndt.filter((r) => r.lot === l.lot),
        cover: dom.ndtCoverage(l.tags.length, S.pipe.ndt.filter((r) => r.lot === l.lot)), shortfall: dom.ndtSelect(l.lot, l.pct, l.tags, S.pipe.ndt.filter((r) => r.lot === l.lot && r.reason !== 'repair').map((r) => ({ tag: r.tag, reason: r.reason, for: r.for, result: r.result }))).shortfall })),
        repair: dom.repairRate(S.pipe.ndt.filter((r) => r.result && r.reason !== 'repair').map((r) => ({ stamp: r.lot.split('|')[1], result: r.result })), 5), repairLimit: 5, firstPassYield: dom.firstPassYield(S.pipe.ndt.filter((r) => r.result && r.reason !== 'repair').map((r) => ({ tag: r.tag, result: r.result }))), rule: dom.DEFAULT_NDT_RULE, can: { plan: true, report: true } }]; }],
    ['POST', /^\/site\/projects\/[^/]+\/ndt\/select$/, () => [200, { added: ndtPick() }]],
    ['POST', /^\/site\/ndt\/[^/]+\/result$/, (u, raw) => { const b = body(raw); const r = S.pipe.ndt.find((x) => x.id === u.split('/')[3]); if (r.result) return problem(409, 'ndt-done', 'Done');
      Object.assign(r, { result: b.result, reportRef: b.reportRef, testedOn: today() }); const w = S.pipe.welds.find((x) => x.tag === r.tag);
      if (b.result === 'reject') { w.state = 'repair'; w.repairs = (w.repairs ?? 0) + 1; } else if (r.reason === 'repair') w.state = 'welded';
      return [200, { result: b.result, added: b.result === 'reject' && r.reason !== 'repair' ? ndtPick(r.lot) : [] }]; }],
    ['POST', /^\/site\/ndt\/[^/]+\/substitute$/, (u, raw) => { const b = body(raw); const r = S.pipe.ndt.find((x) => x.id === u.split('/')[3]);
      if (r.result || r.reason !== 'random') return problem(409, 'not-substitutable', 'No'); const l = pipeLots().get(r.lot);
      if (!l.tags.includes(b.tag) || S.pipe.ndt.some((x) => x.lot === r.lot && x.tag === b.tag)) return problem(409, 'not-in-lot', 'No');
      Object.assign(r, { replacedFrom: r.tag, replaceReason: b.reason, tag: b.tag }); return [200, { tag: b.tag }]; }],
    ['POST', /^\/site\/welds\/[^/]+\/repaired$/, (u) => { const w = S.pipe.welds.find((x) => x.id === u.split('/')[3]); if (w.state !== 'repair') return problem(409, 'not-in-repair', 'No');
      if (S.pipe.ndt.some((x) => x.tag === w.tag && x.reason === 'repair' && !x.result)) return problem(409, 'ndt-pending', 'No');
      const last = [...S.pipe.ndt].reverse().find((x) => x.tag === w.tag); const r = { id: nid('nd'), tag: w.tag, lot: last.lot, reason: 'repair', for: `R${w.repairs}`, result: null, reportRef: null, testedOn: null, replacedFrom: null, replaceReason: null }; S.pipe.ndt.push(r); return [200, { id: r.id, repair: w.repairs }]; }],
    /* WF-4c: test packs with the real rules (packReadiness, pressureVerdict) and the heat treatment */
    ['GET', /^\/site\/projects\/[^/]+\/test-packs\?/, () => [200, { items: S.pipe.packs.map(packView), can: { plan: true, report: true } }]],
    ['PUT', /^\/site\/projects\/[^/]+\/test-packs$/, (u, raw) => { const b = body(raw); const bars = new Set(b.lines.map((l) => S.pipe.classes.find((c) => c.code === S.pipe.lines.find((x) => x.line === l)?.classCode)?.testBar ?? null));
      if (bars.size > 1) return problem(422, 'mixed-pressure', 'Mixed'); const code = b.code.toUpperCase(); let p = S.pipe.packs.find((x) => x.code === code);
      if (!p) { p = { id: `tp-${code}`, code, lines: b.lines, state: 'open', test: null }; S.pipe.packs.push(p); } else p.lines = b.lines; return [200, { id: p.id }]; }],
    ['POST', /^\/site\/test-packs\/[^/]+\/test$/, (u, raw) => { const b = body(raw); const p = S.pipe.packs.find((x) => x.id === u.split('/')[3]); if (p.state === 'passed') return problem(409, 'pack-tested', 'Tested');
      const v = packView(p); if (!v.ready) return problem(409, 'pack-not-ready', 'Not ready');
      const pv = dom.pressureVerdict({ testBar: v.testBar, holdMin: v.holdMin }, { bar: b.bar, minutes: b.minutes }); if (pv) return problem(409, pv, pv);
      (p.attempts ??= []).push({ seq: p.attempts.length + 1, bar: b.bar, minutes: b.minutes, passed: b.passed, on: today() });
      p.state = b.passed ? 'passed' : 'failed'; p.test = { bar: b.bar, minutes: b.minutes, on: today() }; return [200, { state: p.state, ncr: null }]; }],
    ['POST', /^\/site\/test-packs\/[^/]+\/items$/, (u, raw) => { const b = body(raw); const p = S.pipe.packs.find((x) => x.id === u.split('/')[3]); (p.items ??= []).push({ id: `ti-${b.ref}`, ref: b.ref.toUpperCase(), kind: b.kind, reinstatedOn: null, reinstatedBy: null, verifiedOn: null }); return [201, { id: `ti-${b.ref}` }]; }],
    ['POST', /^\/site\/test-pack-items\/[^/]+\/reinstate$/, (u, raw) => { const b = body(raw); const id = u.split('/')[3]; const p = S.pipe.packs.find((x) => (x.items ?? []).some((i) => i.id === id)); const it = p.items.find((i) => i.id === id);
      if (p.state !== 'passed') return problem(409, 'not-passed', 'No');
      if (!b.verify) { it.reinstatedOn = today(); it.reinstatedBy = me(); return [204, null]; }
      if (!it.reinstatedOn) return problem(409, 'not-reinstated', 'No'); if (it.reinstatedBy === me()) return problem(403, 'permission-denied', 'Verified by someone other than who put it back'); it.verifiedOn = today(); return [204, null]; }],
    ['POST', /^\/site\/test-packs\/[^/]+\/release$/, (u) => { const p = S.pipe.packs.find((x) => x.id === u.split('/')[3]); const r = dom.packRelease(p.state, (p.items ?? []).map((i) => ({ ref: i.ref, reinstated: !!i.reinstatedOn, verified: !!i.verifiedOn })));
      if (r.issue) return problem(409, r.issue, 'No'); if (jointsOpenOf(p.lines).length) return problem(409, 'joints-open', 'No'); p.state = 'released'; return [200, { state: 'released' }]; }],
    ['PUT', /^\/site\/projects\/[^/]+\/bond-methods$/, (u, raw) => { const b = body(raw); if (!(b.low < b.high)) return problem(422, 'band', 'No'); if (b.uncertainty * 2 >= b.high - b.low) return problem(422, 'uncertainty-band', 'No');
      const code = b.code.trim().toUpperCase(); const revision = S.pipe.bondMethods.filter((x) => x.code === code).length + 1; const id = `bm-${code}-${revision}`; S.pipe.bondMethods.push({ id, code, revision, series: b.series.toUpperCase(), kitCode: b.kitCode.toUpperCase(), windowMin: b.windowMin, low: b.low, high: b.high, holdMin: b.holdMin, maxGapMin: b.maxGapMin, uncertainty: b.uncertainty, channels: [...new Set(b.channels)], source: b.source }); return [200, { id, revision }]; }],
    ['GET', /^\/site\/projects\/[^/]+\/bond-joints$/, () => [200, { methods: bondMethods(), can: { plan: true, report: true }, accepted: dom.acceptedJoints(S.pipe.bonds.flatMap((j) => j.attempts.map((a) => ({ joint: j.id, accepted: a.state === 'accepted' })))), items: S.pipe.bonds.map((j) => ({ ...j, attempts: j.attempts.map((a) => ({ ...a, mine: a.by === me() })) })) }]],
    ['POST', /^\/site\/projects\/[^/]+\/bond-joints\/import$/, (u, raw) => { const b = body(raw); if (b.rows.some((r) => !S.pipe.lines.some((l) => l.line === r.line))) return problem(422, 'joint-list-errors', 'No');
      for (const r of b.rows) { const ref = r.ref.toUpperCase(); const h = S.pipe.bonds.find((j) => j.ref === ref); const v = { line: r.line, drawing: r.drawing ?? null, size: r.size, series: r.series.toUpperCase() }; if (h) Object.assign(h, v); else S.pipe.bonds.push({ id: `bj-${ref}`, ref, ...v, attempts: [] }); } return [200, { count: b.rows.length }]; }],
    ['POST', /^\/site\/bond-joints\/[^/]+\/attempts$/, (u, raw) => { const b = body(raw); const j = S.pipe.bonds.find((x) => x.id === u.split('/')[3]); const m = S.pipe.bondMethods.find((x) => x.id === b.methodId); if (!m) return problem(422, 'procedure-unknown', 'No');
      const hash = b.trace ? createHash('sha256').update(b.trace, 'utf8').digest('hex') : null; const same = hash && j.attempts.find((a) => a.hash === hash); if (same) return [200, { id: same.id, seq: same.seq, issues: same.issues, same: true }];
      if (j.attempts.some((a) => a.state === 'accepted')) return problem(409, 'joint-accepted', 'No'); if (j.attempts.some((a) => a.state === 'recorded')) return problem(409, 'cycle-open', 'No');
      const win = dom.mixWindow(b.mixedAt, b.appliedAt, m.windowMin); const useDay = win.verdict === 'invalid' ? today() : new Date(Date.parse(b.appliedAt)).toISOString().slice(0, 10);
      const issues = []; if (m.series !== j.series) issues.push('method-series'); issues.push(...dom.kitIssues({ series: b.kitSeries, kitCode: b.kitCode, expiresOn: b.kitExpires ?? null }, m, useDay).map((x) => `kit-${x}`)); if (win.verdict !== 'within') issues.push(`window-${win.verdict}`);
      let cure = null; if (b.trace) { const t = dom.parseTrace(b.trace, b.unit ?? 'C'); if (!t.samples.length) return problem(422, 'trace-empty', 'No'); cure = dom.reviewTrace(t, m); if (cure.verdict !== 'accepted') issues.push(`cure-${cure.verdict}`); } else issues.push('cure-missing');
      const seq = j.attempts.length + 1; const a = { id: `ba-${j.ref}-${seq}`, seq, method: m, kitLot: b.kitLot, kitExpires: b.kitExpires ?? null, fitterRef: b.fitterRef, qualRef: b.qualRef, mixedAt: b.mixedAt, appliedAt: b.appliedAt, window: win, hash, cure, issues, state: 'recorded', recordedOn: today(), by: me(), note: null }; j.attempts.push(a); return [200, { id: a.id, seq, issues, window: win, cure, same: false }]; }],
    ['POST', /^\/site\/bond-attempts\/[^/]+\/review$/, (u, raw) => { const b = body(raw); const id = u.split('/')[3]; const j = S.pipe.bonds.find((x) => x.attempts.some((a) => a.id === id)); const a = j.attempts.find((x) => x.id === id);
      if (a.state !== 'recorded') return problem(409, 'cycle-reviewed', 'No'); if (a.by === me()) return problem(403, 'permission-denied', 'Reviewed by someone other than who recorded it'); const note = b.note?.trim() || null;
      if (b.accept && a.issues.length) return problem(409, 'attempt-issues', 'No'); if (!b.accept && !note) return problem(422, 'note-required', 'No'); a.state = b.accept ? 'accepted' : 'rejected'; a.note = note; return [200, { state: a.state, ncr: null }]; }],
    ['PUT', /^\/site\/projects\/[^/]+\/bolting-procedures$/, (u, raw) => { const b = body(raw); if (!(b.low <= b.target && b.target <= b.high && b.low < b.high)) return problem(422, 'bolt-limits', 'No');
      const code = b.code.trim().toUpperCase(); const revision = S.pipe.bolting.filter((x) => x.code === code).length + 1; const id = `bp-${code}-${revision}`; S.pipe.bolting.push({ id, code, revision, quantity: b.quantity, unit: b.unit, target: b.target, low: b.low, high: b.high, finalPass: b.finalPass, source: b.source }); return [200, { id, revision }]; }],
    ['GET', /^\/site\/projects\/[^/]+\/flange-joints$/, () => [200, { procedures: boltProcs(), can: { plan: true, report: true }, items: S.pipe.joints.map(jointView) }]],
    ['POST', /^\/site\/projects\/[^/]+\/flange-joints\/import$/, (u, raw) => { const b = body(raw); if (b.rows.some((r) => !S.pipe.lines.some((l) => l.line === r.line))) return problem(422, 'joint-list-errors', 'No');
      for (const r of b.rows) { const ref = r.ref.toUpperCase(); const h = S.pipe.joints.find((j) => j.ref === ref); const v = { line: r.line, drawing: r.drawing ?? null, size: r.size, rating: r.rating.toUpperCase(), bolts: r.bolts }; if (h) Object.assign(h, v); else S.pipe.joints.push({ id: `fj-${ref}`, ref, ...v, cycles: [] }); } return [200, { count: b.rows.length }]; }],
    ['POST', /^\/site\/flange-joints\/[^/]+\/cycles$/, (u, raw) => { const b = body(raw); const j = S.pipe.joints.find((x) => x.id === u.split('/')[3]); const pr = S.pipe.bolting.find((x) => x.id === b.procedureId); if (!pr) return problem(422, 'procedure-unknown', 'No');
      const last = j.cycles[j.cycles.length - 1]; if (last && (last.state === 'open' || last.state === 'submitted')) return problem(409, 'cycle-open', 'No'); if (last?.state === 'accepted' && !b.reason?.trim()) return problem(422, 'opening-reason', 'No');
      const seq = j.cycles.length + 1; const id = `fc-${j.ref}-${seq}`; j.cycles.push({ id, seq, config: b.config, procedure: pr, gasketRef: b.gasketRef, boltLot: b.boltLot, toolRef: b.toolRef, calibRef: b.calibRef, reason: b.reason?.trim() || null, state: 'open', startedOn: today(), note: null, submittedBy: null, readings: [] }); return [200, { id, seq }]; }],
    ['POST', /^\/site\/flange-cycles\/[^/]+\/readings$/, (u, raw) => { const b = body(raw); const { j, c } = cycleById(u.split('/')[3]); if (c.state !== 'open') return problem(409, 'cycle-closed', 'No'); const pos = new Set(dom.boltPositions(j.bolts));
      if (b.readings.some((r) => !pos.has(r.position) || r.pass < 1 || r.pass > c.procedure.finalPass)) return problem(422, 'readings-errors', 'No');
      for (const r of b.readings) c.readings.push({ id: nid('br'), position: r.position, pass: r.pass, value: r.value, correctionOf: r.correctionOf ?? null }); return [200, { evidence: evOf(j, c) }]; }],
    ['POST', /^\/site\/flange-cycles\/[^/]+\/submit$/, (u) => { const { j, c } = cycleById(u.split('/')[3]); if (c.state !== 'open') return problem(409, 'cycle-closed', 'No'); const ev = evOf(j, c); if (!ev.complete) return problem(409, 'evidence-incomplete', 'No');
      c.state = 'submitted'; c.submittedBy = me(); return [200, { state: 'submitted', evidence: ev }]; }],
    ['POST', /^\/site\/flange-cycles\/[^/]+\/review$/, (u, raw) => { const b = body(raw); const { c } = cycleById(u.split('/')[3]); if (c.state !== 'submitted') return problem(409, 'cycle-not-submitted', 'No'); if (c.submittedBy === me()) return problem(403, 'permission-denied', 'Reviewed by someone other than who submitted it');
      const note = b.note?.trim() || null; if (!b.accept && !note) return problem(422, 'note-required', 'No'); c.state = b.accept ? 'accepted' : 'rejected'; c.note = note; return [200, { state: c.state, ncr: null }]; }],
    /* AUD-RD #29: heat-treatment procedures (revisions) and cycles with the real rules (parseTrace, reviewTrace) */
    ['GET', /^\/site\/projects\/[^/]+\/pwht-procedures$/, () => [200, pwhtProcs()]],
    ['PUT', /^\/site\/projects\/[^/]+\/pwht-procedures$/, (u, raw) => { const b = body(raw); if (!(b.low < b.high)) return problem(422, 'band', 'No'); if (b.uncertainty * 2 >= b.high - b.low) return problem(422, 'uncertainty-band', 'No');
      const code = b.code.trim().toUpperCase(); const revision = S.pipe.procs.filter((x) => x.code === code).length + 1; const id = `pp-${code}-${revision}`; S.pipe.procs.push({ id, code, revision, low: b.low, high: b.high, holdMin: b.holdMin, maxGapMin: b.maxGapMin, uncertainty: b.uncertainty, channels: [...new Set(b.channels)], source: b.source }); return [200, { id, revision }]; }],
    /* AUD-RD #20: the pieces a weld joins (from the project's stock) and the coverage, with the real rule (traceCoverage) */
    ['POST', /^\/site\/welds\/[^/]+\/ends$/, (u, raw) => { const b = body(raw); const w = S.pipe.welds.find((x) => x.id === u.split('/')[3]); const ends = b.ends.map((x) => (x ? x.trim() : null));
      const bad = ends.map((x, i) => (x && !S.pipe.pieces.some((y) => y.serial === x) ? { path: `ends.${i}`, message: `end-unknown:${x}` } : null)).filter(Boolean);
      if (ends[0] && ends[0] === ends[1]) bad.push({ path: 'ends.1', message: 'end-same' });
      if (bad.length) return [409, { type: 'https://pax/problems/weld-ends', title: 'No', status: 409, slug: 'weld-ends', errors: bad }]; w.ends = ends; return [200, { ends }]; }],
    ['GET', /^\/site\/projects\/[^/]+\/material-trace$/, () => { const ws = S.pipe.welds.filter((w) => w.active && w.state !== 'planned'); const pc = (x) => (x ? S.pipe.pieces.find((y) => y.serial === x) ?? null : null);
      const c = dom.traceCoverage(ws.map((w) => ({ id: w.tag, ends: (w.ends ?? [null, null]).map(pc) }))); const heats = new Map(); for (const w of ws) for (const e of (w.ends ?? []).map(pc)) if (e) heats.set(e.heat, [...new Set([...(heats.get(e.heat) ?? []), w.tag])]);
      return [200, { ...c, heats: [...heats.entries()].map(([heat, welds]) => ({ heat, welds })) }]; }],
    ['POST', /^\/site\/welds\/[^/]+\/pwht-decision$/, (u, raw) => { const b = body(raw); const w = S.pipe.welds.find((x) => x.id === u.split('/')[3]); if (w.pwhtOn) return problem(409, 'pwht-done', 'No'); if (!b.note || b.note.trim().length < 3) return problem(422, 'note-required', 'No');
      Object.assign(w, { pwhtDecision: b.decision, pwhtDecisionNote: b.note.trim() }); return [200, { decision: b.decision }]; }],
    ['GET', /^\/site\/welds\/[^/]+\/pwht$/, (u) => { const w = S.pipe.welds.find((x) => x.id === u.split('/')[3]); const nd = needOf(w); return [200, { tag: w.tag, need: nd.need, hardnessMax: nd.hardnessMax, hardnessScale: nd.hardnessScale, needed: !!w.pwht, welded: w.state === 'welded', treatedOn: w.pwhtOn ?? null, can: { report: true }, procedures: pwhtProcs(), cycles: (w.cycles ?? []).map((c) => ({ ...c, mine: c.by === me() })) }]; }],
    ['POST', /^\/site\/welds\/[^/]+\/pwht$/, (u, raw) => { const b = body(raw); const w = S.pipe.welds.find((x) => x.id === u.split('/')[3]); const nd = needOf(w); if (nd.need === 'unknown') return problem(409, 'pwht-undecided', 'No'); if (nd.need !== 'required') return problem(409, 'pwht-not-needed', 'No'); if (w.state !== 'welded') return problem(409, 'not-welded', 'No'); if (w.pwhtOn) return problem(409, 'pwht-done', 'No');
      const pr = S.pipe.procs.find((x) => x.id === b.procedureId); if (!pr) return problem(422, 'procedure-unknown', 'No'); const cs = (w.cycles ??= []);
      let hash = null; let result = null; let verdict = 'manual';
      if (b.trace) { hash = createHash('sha256').update(b.trace, 'utf8').digest('hex'); const same = cs.find((c) => c.hash === hash); if (same) return [200, { id: same.id, seq: same.seq, verdict: same.verdict, same: true }];
        const t = dom.parseTrace(b.trace, b.unit ?? 'C'); if (!t.samples.length) return problem(422, 'trace-empty', 'No'); if (t.faults.some((f) => f.fault !== 'conflict')) return problem(422, 'trace-lines', 'No');
        result = dom.reviewTrace(t, pr); verdict = result.verdict; }
      if (cs.some((c) => !c.review)) return problem(409, 'cycle-open', 'No');
      const seq = cs.length + 1; const c = { id: `pc-${w.tag}-${seq}`, seq, procedure: pr, method: b.method, chartRef: b.chartRef, unit: b.unit ?? 'C', hash, verdict, result, recordedOn: today(), by: me(), review: null, reviewedOn: null, note: null }; cs.push(c); return [200, { id: c.id, seq, verdict, result, same: false }]; }],
    ['POST', /^\/site\/pwht-cycles\/[^/]+\/review$/, (u, raw) => { const b = body(raw); const id = u.split('/')[3]; const w = S.pipe.welds.find((x) => (x.cycles ?? []).some((c) => c.id === id)); const c = w.cycles.find((x) => x.id === id);
      if (c.review) return problem(409, 'cycle-reviewed', 'No'); if (c.by === me()) return problem(403, 'permission-denied', 'Reviewed by someone other than who recorded it'); const note = b.note?.trim() || null;
      if (b.accept && c.verdict !== 'accepted' && c.verdict !== 'manual') return problem(409, 'trace-not-accepted', 'No'); if (!b.accept && !note) return problem(422, 'note-required', 'No'); if (b.accept && c.verdict === 'manual' && !note) return problem(422, 'note-required', 'No');
      const nd = needOf(w); const hv = dom.hardnessVerdict(b.hardness ?? [], nd.hardnessMax); if (b.accept && hv === 'missing') return problem(422, 'hardness-missing', 'No'); if (b.accept && hv === 'fail') return problem(409, 'hardness-fail', 'No');
      Object.assign(c, { review: b.accept ? 'accepted' : 'rejected', reviewedOn: today(), note, hardness: (b.hardness ?? []).length ? { readings: b.hardness, max: nd.hardnessMax, scale: nd.hardnessScale, verdict: hv } : null }); if (b.accept) w.pwhtOn = today(); return [200, { review: c.review, ncr: null }]; }],
    /* WF-4d: plates and profiles with the real rules (planBars, planPlates, stockToBuy) */
    ['GET', /^\/site\/projects\/[^/]+\/steel\?/, () => [200, { parts: S.steel.parts, proposal: steelPlan(), plans: S.steel.plans, can: { plan: true }, me: me() }]],
    ['PUT', /^\/site\/projects\/[^/]+\/steel\/settings$/, (u, raw) => { S.steel.settings = body(raw); return [204, null]; }],
    ['POST', /^\/site\/projects\/[^/]+\/steel\/import$/, (u, raw) => { const b = body(raw); const seen = new Set(); const errors = [];
      b.rows.forEach((r, i) => { if (seen.has(r.mark)) errors.push({ path: `row.${i + 2}.mark`, message: `${r.mark}:duplicate` }); seen.add(r.mark); });
      if (errors.length) return [422, { type: 'https://pax/problems/cut-list-errors', title: 'Cut list', status: 422, slug: 'cut-list-errors', errors }];
      S.steel.rev += 1; S.steel.parts = b.rows.map((r) => ({ ...r, section: r.section.toUpperCase(), grade: r.grade ? r.grade.toUpperCase() : null, length: r.length ?? null, w: r.w ?? null, h: r.h ?? null })); return [201, { revision: S.steel.rev, parts: b.rows.length }]; }],
    ['POST', /^\/site\/projects\/[^/]+\/steel\/plans$/, () => { const p = { id: nid('sp'), revision: S.steel.plans.length + 1, partsRevision: S.steel.rev, state: 'draft', preparedBy: me(), approvedBy: null, version: 1 }; S.steel.plans.unshift(p); return [201, { id: p.id, revision: p.revision }]; }],
    ['POST', /^\/site\/steel-plans\/[^/]+\/approve$/, (u) => { const p = S.steel.plans.find((x) => x.id === u.split('/')[3]); if (p.preparedBy === me()) return problem(403, 'permission-denied', 'Other person');
      if (p.partsRevision !== S.steel.rev) return problem(409, 'stale-plan', 'Stale'); p.state = 'approved'; p.version += 1; return [200, { state: 'approved' }]; }],
    /* WF-3e (§9.3): four packages of 4×16 need 4,450 m against 3,900 m free; drums of 1,000 m; the item's lead time 21 days */
    ['GET', /^\/site\/projects\/[^/]+\/cables\/shortage\?/, () => { const pks = [['WF-0011', 9, 1200], ['WF-0012', 16, 1100], ['WF-0013', 23, 1050], ['WF-0014', 30, 1100]].map(([code, d, length]) => ({ id: `pk-${code}`, code, start: addDays(today(), d), length }));
      const sh = dom.shortage(pks, 3900, 1000, 21, today());
      return [200, { items: [{ itemId: 'it-cab', code: 'CAB4X16', name: 'Cable 4x16', unit: 'm', leadDays: 21, need: 4450, free: 3900, drumLength: 1000, ...sh, packages: pks.map((x) => ({ ...x, red: sh.red.includes(x.id) })),
        request: sh.missing > 0 ? { legalEntityId: 'le-1', projectId: P1, neededOn: sh.needBy, note: 'shortage', lines: [{ itemId: 'it-cab', description: 'CAB4X16 · Cable 4x16', unit: 'm', qty: sh.drums * 1000 }] } : null }] }]; }],
    /* test fixture: a cable cut with some steps done (as approved daily reports would give them) */
    ['POST', /^\/__e2e\/wf\/cable-steps$/, (u, raw) => { const b = body(raw); const c = S.cables.find((x) => x.tag === b.tag); c.state = 'cut'; S.cableDone[b.tag] = b.done; return [204, null]; }],
    ['GET', /^\/site\/work-packages\/wp-2\/cut-plan$/, () => { const cuts = [413, 333, 293, 263, 183].map((cut, i) => ({ tag: `K${i + 1}`, size: 'CAB4X16', cut }));
      const plan = dom.planCutting(cuts, [{ id: 'u-a', size: 'CAB4X16', left: 1000, opened: false }, { id: 'u-b', size: 'CAB4X16', left: 600, opened: false }]);
      const bound = dom.drumsBound(cuts, [{ id: 'u-a', size: 'CAB4X16', left: 1000, opened: false }, { id: 'u-b', size: 'CAB4X16', left: 600, opened: false }]);
      return [200, { bound, plan: { ...plan, drums: plan.drums.map((d) => ({ ...d, serial: d.drumId === 'u-a' ? 'DR-A' : 'DR-B' })) }, lengths: Object.fromEntries(cuts.map((c) => [c.tag, c.cut])), ids: Object.fromEntries(cuts.map((c) => [c.tag, `cab-${c.tag.toLowerCase()}`])), noSize: [], cut: [] }]; }],
    ['GET', /^\/site\/work-packages\/[^/]+\/cut-plan$/, () => [200, { plan: { drums: [], unplaced: [], opened: 0, waste: 0 }, lengths: {}, noSize: [], cut: [] }]],
    ['GET', /^\/site\/work-packages\/[^/]+\/cut-plans$/, () => [200, { items: S.cutPlans, can: { plan: true }, me: me() }]],
    ['POST', /^\/site\/work-packages\/[^/]+\/cut-plans$/, () => { const p = { id: nid('cp'), revision: S.cutPlans.length + 1, state: 'draft', plan: null, preparedBy: me(), approvedBy: null, version: 1 }; S.cutPlans.unshift(p); return [201, { id: p.id, revision: p.revision }]; }],
    /* §9.4: K3 of 290 m planned at 293; the marks give the length; the real rule blocks short and second cuts */
    ['POST', /^\/site\/cables\/[^/]+\/cut$/, (u, raw) => { const b = body(raw); const tag = u.split('/')[3].replace('cab-', '').toUpperCase(); const planned = { K1: 413, K2: 333, K3: 293, K4: 263, K5: 183 }[tag];
      const r = dom.checkCut({ cableSize: 'CAB4X16', drumSize: 'CAB4X16', alreadyCut: S.cutDone.includes(tag), design: planned - 3, plannedCut: planned, marks: b.marks ? { ...b.marks, countsDown: true } : null, typed: b.typed ?? null }, { ...dom.DEFAULT_CUT_RULES, slack: 0 });
      if (r.block) return problem(409, r.block, r.block); S.cutDone.push(tag); return [200, { actual: r.actual, warn: r.warn, restFits: true, restNeed: 0, reservedLeft: 0, issue: 'WH2-GI-00001', issueId: 'd-cut' }]; }],
    ['POST', /^\/site\/cut-plans\/[^/]+\/approve$/, (u) => { const p = S.cutPlans.find((x) => x.id === u.split('/')[3]);
      if (p.preparedBy === me()) return problem(403, 'permission-denied', 'The plan is approved by someone other than who prepared it');
      p.state = 'approved'; p.approvedBy = me(); p.version += 1; return [200, { reservations: 2 }]; }],
    /* WF-2: norms and the proposal (the tag work wi-3 of the site mock: PT-101..PT-130), with the real packing rule */
    /* WF-4e: each norm with what the closed packages taught (the real learnNorm over the samples a test sets) */
    ['GET', /^\/site\/projects\/[^/]+\/norms$/, () => [200, { items: S.norms.map((x) => ({ ...x, learned: S.learnedSamples.length ? { ...dom.learnNorm(S.learnedSamples), packages: S.learnedSamples.length } : null })), can: { plan: S.role === 'planner' || S.role === 'manager' } }]],
    ['POST', /^\/__e2e\/wf\/learned$/, (u, raw) => { S.learnedSamples = body(raw).samples; return [204, null]; }],
    ['GET', /^\/site\/projects\/[^/]+\/model-links$/, () => [200, { viewerUrl: S.model.url, links: S.model.links, can: { plan: true } }]],
    ['PUT', /^\/site\/projects\/[^/]+\/model-links$/, (u, raw) => { const b = body(raw);
      if (b.viewerUrl !== undefined && b.viewerUrl !== null && (!/^https:\/\/\S+$/.test(b.viewerUrl) || !b.viewerUrl.includes('{ref}'))) return problem(422, 'viewer-url', 'Bad');
      if (b.viewerUrl) S.model.url = b.viewerUrl; for (const r of b.rows ?? []) S.model.links[r.tag] = r.ref; return [200, { linked: (b.rows ?? []).length }]; }],
    ['PUT', /^\/site\/projects\/[^/]+\/norms$/, (u, raw) => { const b = body(raw); S.norms = S.norms.filter((x) => !(x.workItemId === b.workItemId && x.componentId === (b.componentId ?? null)));
      S.norms.push({ workItemId: b.workItemId, componentId: b.componentId ?? null, mhPerCell: b.mhPerCell, factor: b.factor ?? 1, sample: !!b.sample }); return [204, null]; }],
    ['POST', /^\/site\/projects\/[^/]+\/work-fronts\/propose$/, (u, raw) => { const b = body(raw);
      const norm = S.norms.find((x) => x.workItemId === b.workItemId && x.componentId === (b.componentId ?? null));
      if (!norm) return [422, { type: 'https://pax/problems/no-norm', title: 'No norm', status: 422, slug: 'no-norm', errors: [] }];
      const crew = S.crews.find((c) => c.id === b.crewId); const mh = norm.mhPerCell * norm.factor;
      const taken = new Set(S.packages.filter((x) => !['closed', 'cancelled'].includes(x.status)).flatMap((x) => x.cells.map((c) => c.cellKey)));
      const left = Array.from({ length: 30 }, (_, i) => `PT-${101 + i}`).filter((k) => !taken.has(`${b.workItemId}|${b.componentId ?? '-'}|${k}`));
      const prop = dom.proposePackages(left.map((k) => ({ cell: { workItemId: b.workItemId, componentId: b.componentId ?? null, key: k }, mh })), capacity(crew));
      let week = b.weekStart ?? null; const out = [];
      prop.forEach((pp, i) => {
        const code = `WF-${String(S.packages.length + 1).padStart(4, '0')}`; const np = { id: `wp-${code.toLowerCase()}`, projectId: P1, code, title: `PT ${i + 1}/${prop.length}`, discipline: crew.discipline, crewId: crew.id, weekStart: week, status: 'draft', suspended: false, suspendedReason: null, atRisk: false, estMh: pp.mh, rev: 1, version: 1,
          cells: pp.cells.map((c) => ({ workItemId: c.workItemId, componentId: c.componentId, placeKey: c.key, cellKey: dom.scopeCellKey(c), estMh: mh })) };
        S.packages.push(np); out.push({ id: np.id, code: np.code, cells: pp.cells.length, mh: pp.mh, blockedBy: null });
        if (week) week = addDays(week, 7);
      });
      return [201, { packages: out, left: left.length, mhPerCell: mh, capacity: capacity(crew), sample: norm.sample }]; }],
    ['POST', /^\/site\/work-packages\/[^/]+\/draft$/, (u, raw) => { const p = S.packages.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (p.status !== 'draft') return problem(409, 'invalid-state', 'Only a proposal', ['invalid-state']); p.status = b.accept ? 'preparing' : 'cancelled'; p.version += 1; return [200, { status: p.status }]; }],
    /* the weekly plan of project controls with the packages as commitments (PackagePlanRegistry) */
    ['GET', /^\/project-controls\/projects\/[^/]+\/plans$/, () => [200, { items: [], canEdit: false, packageWeeks: plansOf() }]],
    ['GET', /^\/project-controls\/projects\/[^/]+\/schedule$/, () => [200, { schedule: { version: 1, startDate: addDays(today(), -60), calendar: 'all', holidays: [], deadline: null, dataDate: today(), calculatedAt: null, finish: null }, activities: [] }]],
  ];
}
