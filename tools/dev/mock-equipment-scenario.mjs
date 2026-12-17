/* Equipment P0, development only, synthetic data only: machines, assignments, usage, meter, certificates, maintenance
   plans and work orders, with the real domain rules (@pax/domain equipment.ts). The role is switched with
   POST /__e2e/eqp/role {role: 'manager' | 'recorder' | 'hse'}. Reset: POST /__e2e/eqp/reset. */
import { dom } from './mock-incident-scenario.mjs';

const LE = '0193aaaa-0000-7000-8000-0000000000e1';
const P1 = '0193aaaa-0000-7000-8000-000000000101';
let S; let seq;
const nid = (p) => `${p}-${(++seq).toString().padStart(4, '0')}`;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, issues = []) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: issues.map((m) => ({ path: 'equipment', message: m })) }];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function fresh() {
  seq = 0;
  S = { role: 'manager', woNo: 0,
    machines: [
      { id: 'm-ex', legalEntityId: LE, code: 'EX-01', name: 'بیل مکانیکی کوماتسو', machineClass: 'excavator', maker: 'Komatsu', model: 'PC200', plate: null, ownership: 'own', meterUnit: 'hour', meter: 1240, status: 'available', permit: null, version: 1 },
      { id: 'm-cr', legalEntityId: LE, code: 'CR-02', name: 'جرثقیل ۲۵ تن', machineClass: 'crane', maker: 'Tadano', model: null, plate: null, ownership: 'own', meterUnit: 'hour', meter: 5300, status: 'available', permit: null, version: 1 },
      { id: 'm-hr', legalEntityId: LE, code: 'LD-05', name: 'لودر کرایه‌ای', machineClass: 'loader', maker: 'CAT', model: '950', plate: null, ownership: 'hired', meterUnit: 'hour', meter: 800, status: 'available', permit: null, version: 1 },
    ],
    assignments: [], readings: [], wos: [], settings: { certKinds: [], noPermitKinds: [], permitMaxDays: 30, checklists: {}, version: 0 }, hirePosted: {}, inspections: [], fuel: [], extTerms: [], extReceipts: [],
    serviceLines: [{ orderId: 'po-s', lineId: 'pl-s', number: 'PO-0007', supplier: 'کرایه‌ی البرز', currency: 'IRR', description: 'Loader hire with operator', unit: 'h', unitPrice: 2000, qty: 200, left: 200 }],
    /* P1: an hour line proposed by the daily report, and a draft rate written by someone else */
    usage: [{ id: 'u0', machineId: 'm-ex', projectId: P1, day: '2026-11-20', work: 8, idle: 1, down: 0, state: 'proposed', source: 'daily-report', splitReason: null, version: 1 }],
    rates: [{ id: 'r1', machineId: 'm-ex', machineClass: null, projectId: P1, unit: 'hour', bands: [{ from: '2026-01-01', rate: 1000, idlePct: 30 }], minimumUnits: null, state: 'draft', mine: false, version: 1 }],
    certs: [{ id: 'c1', machineId: 'm-cr', kind: 'بازرسی فنی بالابر', reference: 'INS-0042', validUntil: '2026-01-15' }, { id: 'c2', machineId: 'm-ex', kind: 'بیمه', reference: null, validUntil: '2027-06-30' }],
    plans: [{ id: 'pl1', machineId: 'm-ex', name: 'سرویس ۲۵۰ ساعته', everyHours: 250, everyDays: 90, lastHours: 1000, lastDay: today() }],
  };
}
fresh();
const can = () => ({ view: true, manage: S.role === 'manager', usage: S.role !== 'hse', maint: S.role === 'manager', rate: S.role === 'manager', permit: S.role === 'hse', inspect: S.role !== 'hse' });
const pname = (pid) => (pid === P1 ? 'A · برج مسکونی الف' : null);
/* EQP-R1: status and the current assignment from the dates, on every read */
const statusOf = (m) => dom.machineStatus({ openCorrective: S.wos.some((w) => w.machineId === m.id && w.kind === 'corrective' && w.state === 'open'), assignments: S.assignments.filter((a) => a.machineId === m.id).map((a) => ({ from: a.from, to: a.to, cancelled: a.state === 'cancelled' })), today: today() });
const extIdle = (m, term) => { const a = S.assignments.find((x) => x.machineId === m.id && isCurrent(x)); if (!a) return null; const last = S.usage.filter((u) => u.machineId === m.id && u.state === 'accepted' && u.work > 0).map((u) => u.day).sort().at(-1);
  const since = last && last > a.from ? last : a.from; const days = Math.round((Date.parse(`${today()}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86_400_000); return days >= term.idleDays ? days : null; };
const isCurrent = (a) => a.state !== 'cancelled' && a.from <= today() && (a.to ?? '9999-12-31') >= today();
const card = (m) => ({
  machine: { ...m, status: statusOf(m) }, can: can(),
  fuel: (() => { const rep = S.readings.filter((r) => r.machineId === m.id && r.replaced).map((r) => r.day); return dom.fuelRates(S.fuel.filter((f) => f.machineId === m.id).map((f) => ({ ...f, segment: dom.meterSegment(rep, f.day) })), m.fuelNorm ?? null).reverse(); })(),
  inspections: S.inspections.filter((x) => x.machineId === m.id).slice().reverse(), checklist: S.settings.checklists[m.machineClass.toLowerCase()] ?? [],
  assignments: S.assignments.filter((a) => a.machineId === m.id).map((a) => ({ ...a, project: pname(a.projectId), current: isCurrent(a) })),
  certificates: (() => { const mine = S.certs.filter((c) => c.machineId === m.id); const cur = new Set(dom.currentCerts(mine).map((c) => c.id)); return mine.map((c) => ({ ...c, state: cur.has(c.id) ? dom.certState(c.validUntil, today()) : 'superseded' })); })(),
  plans: S.plans.filter((p) => p.machineId === m.id).map((p) => ({ ...p, ...dom.pmState({ ...p, nowHours: m.meter, today: today() }) })),
  usage: S.usage.filter((u) => u.machineId === m.id).map((u) => ({ ...u, project: pname(u.projectId) })),
  workOrders: S.wos.filter((w) => w.machineId === m.id), readings: S.readings.filter((r) => r.machineId === m.id),
});

export function equipmentRoutes() {
  return [
    ['POST', /^\/__e2e\/eqp\/reset$/, () => { fresh(); return [204, null]; }],
    ['POST', /^\/__e2e\/eqp\/role$/, (u, raw) => { S.role = body(raw).role; return [204, null]; }],
    ['GET', /^\/equipment\/places$/, () => [200, { hireEntities: S.role === 'manager' ? [{ id: LE, name: 'شرکت نمونه' }] : [], settingsEntities: S.role === 'recorder' ? [] : [{ id: LE, name: 'شرکت نمونه' }], entities: S.role === 'manager' ? [{ id: LE, name: 'شرکت نمونه' }] : [], projects: [{ id: P1, code: 'A', name: 'برج مسکونی الف', legalEntityId: LE }] }]],
    ['GET', /^\/equipment\/machines$/, () => [200, { items: S.machines.map((m) => { const st = dom.currentCerts(S.certs.filter((c) => c.machineId === m.id)).map((c) => dom.certState(c.validUntil, today())); const term = S.extTerms.find((t) => t.machineId === m.id && t.state === 'active'); return { ...m, status: statusOf(m), idleDays: term ? extIdle(m, term) : null, certificate: st.includes('expired') ? 'expired' : st.includes('warn-7') ? 'warn-7' : st.includes('warn-30') ? 'warn-30' : st.length ? 'valid' : null }; }) }]],
    ['POST', /^\/equipment\/machines$/, (u, raw) => {
      if (S.role !== 'manager') return problem(403, 'permission-denied', 'Needs equipment.machine.manage');
      const b = body(raw); const code = b.code.trim().toUpperCase();
      if (S.machines.some((m) => m.code === code)) return problem(409, 'duplicate-code', 'A machine with this code exists');
      const m = { id: nid('m'), legalEntityId: b.legalEntityId, code, name: b.name, machineClass: b.machineClass, maker: b.maker ?? null, model: null, plate: b.plate ?? null, ownership: b.ownership, meterUnit: b.meterUnit ?? 'hour', meter: 0, status: 'available', permit: null, version: 1 };
      S.machines.push(m); return [201, { id: m.id }];
    }],
    ['GET', /^\/equipment\/machines\/[^/]+$/, (u) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); return m ? [200, card(m)] : problem(404, 'not-found', 'Not found'); }],
    ['POST', /^\/equipment\/machines\/[^/]+\/assign$/, (u, raw) => {
      if (S.role !== 'manager') return problem(403, 'permission-denied', 'Needs equipment.machine.manage');
      const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      if (S.wos.some((w) => w.machineId === m.id && w.kind === 'corrective' && w.state === 'open')) return problem(409, 'machine-down', 'Down', ['machine-down']);
      const judged = b.from > today() ? b.from : today();
      const permit = m.permit && m.permit.until >= judged && m.permit.from <= judged ? m.permit.reason : null;
      if (dom.assignBlocked(S.certs.filter((c) => c.machineId === m.id), judged, true, S.settings.noPermitKinds)) return problem(409, 'certificate-no-permit', 'A kind no safety permission covers has expired', ['certificate-no-permit']);
      if (dom.assignBlocked(S.certs.filter((c) => c.machineId === m.id), judged, !!permit)) return problem(409, 'certificate-expired', 'Certificate expired', ['certificate-expired']);
      if (S.assignments.some((a) => a.machineId === m.id && a.state !== 'cancelled' && dom.assignmentsOverlap(a, { from: b.from, to: b.to ?? null }))) return problem(409, 'assigned', 'Assigned elsewhere', ['assigned']);
      const a = { id: nid('a'), machineId: m.id, projectId: b.projectId, from: b.from, to: b.to ?? null, state: 'active', safetyPermission: permit };
      S.assignments.push(a); m.status = 'assigned'; return [201, { id: a.id }];
    }],
    ['POST', /^\/equipment\/machines\/[^/]+\/permit$/, (u, raw) => {
      if (S.role !== 'hse') return problem(403, 'permission-denied', 'Needs equipment.safety.permit');
      const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      const max = new Date(Date.now() + S.settings.permitMaxDays * 86_400_000).toISOString().slice(0, 10);
      if (b.until > max) return problem(400, 'validation', `A permission lasts at most ${S.settings.permitMaxDays} days`);
      if (dom.assignBlocked(S.certs.filter((c) => c.machineId === m.id), today(), true, S.settings.noPermitKinds)) return problem(409, 'certificate-no-permit', 'A kind no safety permission covers has expired', ['certificate-no-permit']);
      m.permit = { reason: b.reason, from: today(), until: b.until }; return [204, null];
    }],
    ['POST', /^\/equipment\/machines\/[^/]+\/usage$/, (u, raw) => {
      const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      const total = b.work + (b.idle ?? 0) + (b.down ?? 0);
      if (!S.assignments.some((a) => a.machineId === m.id && a.projectId === b.projectId && a.from <= b.day && (a.to ?? '9999') >= b.day)) return problem(409, 'not-assigned', 'Not assigned', ['not-assigned']);
      const same = S.usage.filter((x) => x.machineId === m.id && x.day === b.day && x.state === 'accepted').map((x) => ({ day: x.day, hours: x.work + x.idle + x.down }));
      if (S.settings.requireCheck && b.work > 0 && !S.inspections.some((x) => x.machineId === m.id && x.day === b.day && x.result !== 'critical')) return problem(409, 'no-check', 'No passing daily check that day', ['no-check']);
      const d = dom.doubleBooking(same, { day: b.day, hours: total }, !!b.splitReason);
      if (d) return problem(409, d, d, [d]);
      const x = { id: nid('u'), machineId: m.id, projectId: b.projectId, day: b.day, work: b.work, idle: b.idle ?? 0, down: b.down ?? 0, state: 'accepted', source: 'entered', splitReason: b.splitReason ?? null };
      S.usage.unshift(x); return [201, { id: x.id, state: 'accepted' }];
    }],
    ['POST', /^\/equipment\/usage\/[^/]+\/decide$/, (u, raw) => { const x = S.usage.find((y) => y.id === u.split('/')[3]); const b = body(raw); if (x.state !== 'proposed') return problem(409, 'version-conflict', 'Decided already');
      if (b.accept) { let others = S.usage.filter((y) => y !== x && y.machineId === x.machineId && y.day === x.day && y.state === 'accepted'); const rep = b.replaces ? others.find((y) => y.id === b.replaces) : null;
        if (rep) { others = others.filter((y) => y !== rep); rep.state = 'superseded'; rep.note = `replaced by ${x.id}`; }
        if (others.length && (b.splitReason ?? '').trim().length < 5) return problem(409, 'already-has-hours', 'The machine already has hours that day', ['already-has-hours']);
        if (others.length) x.splitReason = b.splitReason; }
      x.state = b.accept ? 'accepted' : 'refused'; x.version += 1; return [204, null]; }],
    ['GET', /^\/equipment\/machines\/[^/]+\/rates$/, (u) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); return [200, { items: S.role !== 'manager' ? [] : S.rates.filter((r) => r.machineId === m.id || r.machineClass === m.machineClass).map((r) => ({ ...r, forMachine: !!r.machineId, project: pname(r.projectId) })) }]; }],
    ['POST', /^\/equipment\/rates$/, (u, raw) => { const b = body(raw); const r = { id: nid('r'), machineId: b.machineId ?? null, machineClass: b.machineClass ?? null, projectId: b.projectId, unit: b.unit, bands: b.bands, minimumUnits: b.minimumUnits ?? null, state: 'draft', mine: true, version: 1 }; S.rates.unshift(r); return [201, { id: r.id }]; }],
    ['POST', /^\/equipment\/rates\/[^/]+\/approve$/, (u) => { const r = S.rates.find((x) => x.id === u.split('/')[3]); if (r.mine) return problem(403, 'permission-denied', 'Who wrote the rate does not approve it');
      if (S.rates.some((x) => x !== r && x.state === 'approved' && x.projectId === r.projectId && (r.machineId ? x.machineId === r.machineId : x.machineClass === r.machineClass))) return problem(409, 'rate-exists', 'An approved rate exists', ['rate-exists']);
      r.state = 'approved'; r.version += 1; return [204, null]; }],
    ['POST', /^\/equipment\/rates\/[^/]+\/amend$/, (u, raw) => { const r = S.rates.find((x) => x.id === u.split('/')[3]); const b = body(raw); if (r.bands.some((y) => y.from >= b.band.from)) return problem(400, 'validation', 'An amendment starts after the last band'); r.bands = [...r.bands, b.band]; r.version += 1; return [204, null]; }],
    ['GET', /^\/equipment\/machines\/[^/]+\/hire/, (u) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); const q = new URLSearchParams(u.split('?')[1] ?? '');
      const rate = S.rates.find((r) => r.state === 'approved' && r.projectId === q.get('projectId') && (r.machineId === m.id || r.machineClass === m.machineClass));
      if (!rate) return [200, { rate: null, amount: null, lines: [], unrated: 0 }];
      const days = S.usage.filter((x) => x.machineId === m.id && x.projectId === q.get('projectId') && x.state === 'accepted' && x.day >= q.get('from') && x.day <= q.get('to')).map((x) => ({ day: x.day, work: x.work, idle: x.idle }));
      return [200, { rate: { id: rate.id, unit: rate.unit, bands: rate.bands }, ...dom.hireCharge(days, rate.bands, { minimumUnits: rate.minimumUnits ?? undefined, dp: 2, unit: rate.unit === 'hour' ? 'hour' : 'day' }) }]; }],
    ['POST', /^\/equipment\/machines\/[^/]+\/meter$/, (u, raw) => {
      const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      const i = dom.meterIssue(m.meter, b.value, !!b.replaced);
      if (i) return problem(409, i === 'backwards' ? 'meter-backwards' : 'validation', i, [i]);
      m.meter = b.value; S.readings.unshift({ machineId: m.id, day: b.day, value: b.value, replaced: !!b.replaced, reason: b.reason ?? null }); return [200, { meter: b.value }];
    }],
    ['POST', /^\/equipment\/assignments\/[^/]+\/end$/, (u, raw) => { const a = S.assignments.find((x) => x.id === u.split('/')[3]); const b = body(raw); a.to = b.to; a.state = 'ended'; const m = S.machines.find((x) => x.id === a.machineId); m.status = dom.machineStatus({ openCorrective: S.wos.some((w) => w.machineId === m.id && w.kind === 'corrective' && w.state === 'open'), assignments: S.assignments.filter((x) => x.machineId === m.id), today: today() }); return [204, null]; }],
    ['GET', /^\/equipment\/projects\/[^/]+\/machines/, (u) => { const pid = u.split('/')[3].split('?')[0]; const d = new URLSearchParams(u.split('?')[1] ?? '').get('day');
      return [200, { items: S.machines.filter((m) => S.assignments.some((a) => a.machineId === m.id && a.projectId === pid && a.state !== 'cancelled' && a.from <= d && (a.to ?? '9999-12-31') >= d)).map((m) => ({ id: m.id, code: m.code, name: m.name, machineClass: m.machineClass })) }]; }],
    ['PUT', /^\/equipment\/machines\/[^/]+$/, (u, raw) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw); if (S.role !== 'manager') return problem(403, 'permission-denied', 'Needs manage');
      Object.assign(m, { name: b.name, maker: b.maker ?? null, model: b.model ?? null, plate: b.plate ?? null, fuelNorm: b.fuelNorm ?? null, version: m.version + 1 }); return [200, { id: m.id }]; }],
    ['POST', /^\/equipment\/machines\/[^/]+\/fuel$/, (u, raw) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      const rep = S.readings.filter((r) => r.machineId === m.id && r.replaced).map((r) => r.day);
      const prior = S.fuel.filter((f) => f.machineId === m.id).map((f) => ({ ...f, segment: dom.meterSegment(rep, f.day) }));
      if (!dom.fuelFits(prior, { day: b.day, litres: b.litres, meter: b.meter, segment: dom.meterSegment(rep, b.day) })) return problem(409, 'meter-back', 'The meter does not fit', ['meter-back']);
      S.fuel.push({ id: nid('f'), machineId: m.id, day: b.day, source: b.source, litres: b.litres, meter: b.meter, full: b.full !== false, cost: b.cost ?? null, reference: b.reference ?? null }); return [201, { id: 'f' }]; }],
    ['POST', /^\/equipment\/machines\/[^/]+\/inspections$/, (u, raw) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      const items = S.settings.checklists[m.machineClass.toLowerCase()] ?? []; if (!items.length) return problem(409, 'no-checklist', 'No checklist', ['no-checklist']);
      const r = dom.inspectionResult(items, b.answers); if (r.missing.length || r.noteMissing.length) return problem(400, 'validation', 'Answer every item');
      let workOrder = null; if (r.result === 'critical') { workOrder = `WO-${String(S.wos.length + 1).padStart(5, '0')}`; S.wos.unshift({ id: nid('w'), machineId: m.id, number: workOrder, kind: 'corrective', title: 'Daily check', state: 'open', openedOn: today(), closedOn: null, cost: null, version: 1 }); m.status = 'down'; }
      S.inspections.push({ id: nid('i'), machineId: m.id, day: today(), result: r.result, failed: r.failed.map((f) => ({ text: f.text, note: b.answers.find((a) => a.itemId === f.id).note, critical: f.critical })) });
      return [201, { id: 'i', result: r.result, workOrder }]; }],
    ['GET', /^\/equipment\/machines\/[^/]+\/external$/, (u) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); const term = S.extTerms.find((t) => t.machineId === m.id && t.state === 'active');
      return [200, { term: term ? { ...term, line: S.serviceLines.find((l) => l.lineId === term.orderLineId) ?? null } : null, receipts: term ? S.extReceipts.filter((x) => x.termId === term.id).slice().reverse() : [], idle: term && extIdle(m, term) ? { days: extIdle(m, term) } : null, lines: S.serviceLines }]; }],
    ['PUT', /^\/equipment\/machines\/[^/]+\/external$/, (u, raw) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw); if (m.ownership === 'own') return problem(409, 'not-hired', 'An own machine', ['not-hired']);
      S.extTerms.forEach((t) => { if (t.machineId === m.id) t.state = 'ended'; }); const id = nid('t'); S.extTerms.push({ id, machineId: m.id, orderLineId: b.orderLineId, unit: b.unit, minimumUnits: b.minimumUnits ?? null, idlePct: b.idlePct ?? 0, fuelBy: b.fuelBy, operatorBy: b.operatorBy, idleDays: b.idleDays ?? 3, from: b.from ?? today(), state: 'active', version: 1 }); return [200, { id }]; }],
    ['POST', /^\/equipment\/machines\/[^/]+\/external\/receipts$/, (u, raw) => { const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw); const term = S.extTerms.find((t) => t.machineId === m.id && t.state === 'active');
      if (!term) return problem(409, 'no-term', 'No term', ['no-term']); const line = S.serviceLines.find((l) => l.lineId === term.orderLineId);
      const ym = b.date.slice(0, 7); const startsOn = `${ym}-01`; const endsOn = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
      const fromD = term.from > startsOn ? term.from : startsOn;
      const days = S.usage.filter((x) => x.machineId === m.id && x.state === 'accepted' && x.day >= fromD && x.day <= endsOn).map((x) => ({ day: x.day, work: x.work, idle: x.idle }));
      const amount = dom.hireCharge(days, [{ from: '1900-01-01', rate: line.unitPrice, idlePct: term.idlePct }], { minimumUnits: term.minimumUnits ?? undefined, dp: 4, unit: term.unit === 'hour' ? 'hour' : 'day' }).amount;
      const units = Math.round((amount / line.unitPrice) * 10000) / 10000; const already = S.extReceipts.filter((x) => x.termId === term.id && x.periodStart === startsOn).reduce((t, x) => t + x.units, 0); const diff = Math.round((units - already) * 10000) / 10000;
      if (diff > line.left) return problem(409, 'over-order', 'More than left on the order', ['over-order']);
      const res = { period: { startsOn, endsOn }, units, already, diff, amount: diff * line.unitPrice, unitPrice: line.unitPrice, currency: line.currency, left: line.left, dryRun: !!b.dryRun };
      if (!b.dryRun && Math.abs(diff) >= 1e-4) { line.left -= diff; S.extReceipts.push({ termId: term.id, periodStart: startsOn, periodEnd: endsOn, seq: S.extReceipts.filter((x) => x.termId === term.id && x.periodStart === startsOn).length, units: diff, amount: diff * line.unitPrice }); }
      return [200, res]; }],
    ['POST', /^\/equipment\/hire-runs$/, (u, raw) => { const b = body(raw); if (S.role !== 'manager') return problem(403, 'permission-denied', 'Needs equipment.rate.manage');
      const ym = b.date.slice(0, 7); const startsOn = `${ym}-01`; const endsOn = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
      const pairs = [...new Set(S.usage.filter((x) => x.state === 'accepted' && x.day >= startsOn && x.day <= endsOn).map((x) => `${x.machineId}|${x.projectId}`))];
      const posted = []; const unrated = []; let unchanged = 0;
      for (const pr of pairs) { const [mid, pid] = pr.split('|'); const m = S.machines.find((x) => x.id === mid);
        const rate = S.rates.find((r) => r.state === 'approved' && r.projectId === pid && (r.machineId === mid || r.machineClass === m.machineClass));
        if (!rate) { unrated.push({ machine: m.code, project: 'A' }); continue; }
        const days = S.usage.filter((x) => x.machineId === mid && x.projectId === pid && x.state === 'accepted' && x.day >= startsOn && x.day <= endsOn).map((x) => ({ day: x.day, work: x.work, idle: x.idle }));
        const amount = Math.round(dom.hireCharge(days, rate.bands, { dp: 0, unit: rate.unit === 'hour' ? 'hour' : 'day' }).amount); const key = `${startsOn}|${pr}`;
        const done = (S.hirePosted[key] ?? []).reduce((t, x) => t + x, 0); const diff = amount - done;
        if (!diff) { unchanged += 1; continue; }
        posted.push({ machine: m.code, project: 'A', amount: String(diff), seq: (S.hirePosted[key] ?? []).length, date: endsOn });
        if (!b.dryRun) S.hirePosted[key] = [...(S.hirePosted[key] ?? []), diff]; }
      return [200, { period: { startsOn, endsOn, open: true }, date: endsOn, currency: 'IRR', posted, unrated, unchanged, dryRun: !!b.dryRun }]; }],
    ['GET', /^\/equipment\/settings\/[^/]+$/, () => [200, { ...S.settings, can: { kinds: S.role === 'manager', permit: S.role === 'hse' } }]],
    ['PUT', /^\/equipment\/settings\/[^/]+$/, (u, raw) => { const b = body(raw); if (b.expectedVersion !== S.settings.version) return problem(409, 'version-conflict', 'Changed meanwhile');
      if (b.certKinds !== undefined && S.role !== 'manager') return problem(403, 'permission-denied', 'Needs equipment.machine.manage');
      if (b.permitMaxDays !== undefined && S.role !== 'hse') return problem(403, 'permission-denied', 'Needs equipment.safety.permit');
      if (b.permitMaxDays !== undefined && b.permitMaxDays > 30 && (b.reason ?? '').trim().length < 10) return problem(400, 'validation', 'Above 30 days, say why');
      if (b.noPermitKinds !== undefined && S.role !== 'hse') return problem(403, 'permission-denied', 'Needs equipment.safety.permit');
      if (b.noPermitKinds !== undefined) { if (b.noPermitKinds.some((k) => !S.settings.certKinds.some((y) => y.toLowerCase() === k.toLowerCase()))) return problem(400, 'validation', 'Each kind is one of the list'); if (S.settings.noPermitKinds.some((k) => !b.noPermitKinds.some((y) => y.toLowerCase() === k.toLowerCase())) && (b.reason ?? '').trim().length < 10) return problem(400, 'validation', 'Say why'); S.settings.noPermitKinds = b.noPermitKinds; }
      if (b.certKinds !== undefined) S.settings.certKinds = b.certKinds; if (b.checklists !== undefined) S.settings.checklists = b.checklists; if (b.requireCheck !== undefined) S.settings.requireCheck = b.requireCheck; if (b.permitMaxDays !== undefined) S.settings.permitMaxDays = b.permitMaxDays; S.settings.version += 1; return [204, null]; }],
    ['POST', /^\/equipment\/machines\/[^/]+\/certificates$/, (u, raw) => { const b = body(raw);
      if (S.settings.certKinds.length) { const held = S.certs.filter((c) => c.machineId === u.split('/')[3]).map((c) => c.kind); const k = [...S.settings.certKinds, ...held].find((x) => x.toLowerCase() === b.kind.trim().toLowerCase()); if (!k) return problem(400, 'validation', 'A certificate kind of the company list'); b.kind = held.find((x) => x.toLowerCase() === k.toLowerCase()) ?? k; } S.certs.push({ id: nid('c'), machineId: u.split('/')[3], kind: b.kind, reference: b.reference ?? null, validUntil: b.validUntil }); { const m = S.machines.find((x) => x.id === u.split('/')[3]); if (!dom.assignBlocked(S.certs.filter((c) => c.machineId === m.id), today(), false)) m.permit = null; } return [201, { id: 'c' }]; }],
    ['POST', /^\/equipment\/machines\/[^/]+\/plans$/, (u, raw) => { const b = body(raw); S.plans.push({ id: nid('pl'), machineId: u.split('/')[3], ...b }); return [201, { id: 'p' }]; }],
    ['POST', /^\/equipment\/machines\/[^/]+\/work-orders$/, (u, raw) => {
      const m = S.machines.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      const w = { id: nid('w'), machineId: m.id, number: `WO-${String(++S.woNo).padStart(5, '0')}`, kind: b.kind, planId: b.planId ?? null, title: b.title, state: 'open', openedOn: today(), closedOn: null, cost: null, version: 1 };
      S.wos.unshift(w); if (b.kind === 'corrective') m.status = 'down'; return [201, { id: w.id, number: w.number }];
    }],
    ['POST', /^\/equipment\/work-orders\/[^/]+\/close$/, (u, raw) => {
      const w = S.wos.find((x) => x.id === u.split('/')[3]); const b = body(raw); const m = S.machines.find((x) => x.id === w.machineId);
      if (w.kind === 'corrective' && !b.cause) return problem(400, 'validation', 'A corrective work order says its cause');
      Object.assign(w, { state: 'closed', closedOn: today(), cost: b.cost ?? null }); w.version++;
      if (w.planId) Object.assign(S.plans.find((p) => p.id === w.planId), { lastHours: m.meter, lastDay: today() });
      if (m.status === 'down' && !S.wos.some((x) => x.machineId === m.id && x.kind === 'corrective' && x.state === 'open')) m.status = S.assignments.some((a) => a.machineId === m.id && a.state === 'active') ? 'assigned' : 'available';
      return [204, null];
    }],
  ];
}
