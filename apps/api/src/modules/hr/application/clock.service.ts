/* Time-clock file import (ADR-060, H-2b part 1). HR reads a device's CSV export with a mapping (preview first, the same
   computation without storing), then imports it: the punches are kept (raw local time, zone, instant, import and line);
   a punch already kept (same badge, same instant) is skipped, so importing a file again changes nothing. Rejected rows
   are kept with their reason. Punches are paired per badge (packages/domain/src/clock.ts); the hours of each person's
   day become one "device" fact, recomputed for the days the file touches. A punch that cannot be paired makes the day
   "clock-incomplete" (a conflict that holds the month's approval). A badge without a person is kept and counted once
   it is mapped. A locked month is never changed: its days are counted and listed as "after the lock" for review; after
   an unlock, importing the file again applies them. */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { clockHours, isTimeZone, MAX_CLOCK_LINES, pairPunches, readClockFile, type ClockLoose, type ClockMapping, type ClockReject } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { lockedOn, lockedPeriods } from './periods';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from '../../company-core/public-api';
import { EmployeeService } from '../../staff/public-api';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const DAY = 86_400_000;
const sqlInstant = (at: number) => new Date(at).toISOString().slice(0, 23).replace('T', ' ');
const fromInstant = (s: unknown) => Date.parse(`${String(s).replace(' ', 'T')}Z`);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export interface ClockSummary {
  lines: number; punches: number; newPunches: number; duplicates: number; rejected: number;
  unknownBadges: string[]; intervals: number; incomplete: number; people: number; days: number; afterLock: number;
  from: string | null; to: string | null;
}
export interface ClockResult {
  summary: ClockSummary;
  /* samples for the page: the person days, the punches left unpaired, the rejected rows, the days after a lock */
  days: { ref: string; name: string; date: string; hours: number; incomplete: boolean }[];
  loose: (ClockLoose & { name: string | null })[];
  rejects: ClockReject[];
  afterLock: { ref: string; name: string; date: string }[];
}
interface Punch { badge: string; local: string; at: number; direction: 'in' | 'out' | null }

@Injectable()
export class ClockService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(EmployeeService) private readonly employees: EmployeeService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : ''; }

  private read(text: string, m: ClockMapping) {
    if (!isTimeZone(m.timeZone)) throw new ProblemException(400, 'validation', 'An IANA time zone, e.g. Asia/Tehran', {}, [{ path: 'mapping.timeZone', message: 'unknown' }]);
    const r = readClockFile(text, m);
    if (r.punches.length + r.rejects.length > MAX_CLOCK_LINES) throw new ProblemException(413, 'too-many-lines', `At most ${MAX_CLOCK_LINES} lines per file`);
    if (!r.punches.length) throw new ProblemException(422, 'no-punch', 'No row of this file could be read with this mapping', {}, r.rejects.slice(0, 20).map((x) => ({ path: `line ${x.line}`, message: x.reason })));
    return r;
  }

  private async badgeMap(db: Kysely<any>): Promise<Map<string, string>> {
    const rows = await db.selectFrom('hr_clock_badges').select(['badge', 'person_ref']).execute();
    return new Map(rows.map((r: Row) => [r.badge as string, r.person_ref as string]));
  }
  /* ADR-097 (HR-1): the locked months in either calendar; a day is locked when a lock's bounds hold it */
  private async lockedMonths(db: Kysely<any>): Promise<string[]> { return lockedPeriods(db); }

  /* the punches already kept for these badges, around [fromAt, toAt] (a night shift may cross the edge) */
  private async keptPunches(db: Kysely<any>, badges: string[], fromAt: number, toAt: number): Promise<Punch[]> {
    if (!badges.length) return [];
    const rows = await db.selectFrom('hr_clock_punches').select(['badge', 'local_time', 'at_utc', 'direction'])
      .where('badge', 'in', badges).where('at_utc', '>=', sqlInstant(fromAt - 3 * DAY)).where('at_utc', '<=', sqlInstant(toAt + 3 * DAY)).execute();
    return rows.map((r: Row) => ({ badge: r.badge, local: r.local_time, at: fromInstant(r.at_utc), direction: r.direction ?? null }));
  }

  /* everything the import would do, from the file's punches and those already kept */
  private async analyse(ctx: RequestContext, db: Kysely<any>, text: string, m: ClockMapping) {
    const { punches, rejects } = this.read(text, m);
    const badges = [...new Set(punches.map((p) => p.badge))];
    const ats = punches.map((p) => p.at);
    const fromAt = Math.min(...ats); const toAt = Math.max(...ats);
    const map = await this.badgeMap(db);
    /* a person with several badges: all of them are counted together */
    const fileRefs = new Set(badges.map((b) => map.get(b)).filter((r): r is string => !!r));
    const allBadges = [...new Set([...badges, ...[...map.entries()].filter(([, r]) => fileRefs.has(r)).map(([b]) => b)])];
    const kept = await this.keptPunches(db, allBadges, fromAt, toAt);
    const keptKeys = new Set(kept.map((p) => `${p.badge}|${p.at}`));
    const seen = new Set<string>();
    const fresh = punches.filter((p) => { const k = `${p.badge}|${p.at}`; if (keptKeys.has(k) || seen.has(k)) return false; seen.add(k); return true; });
    const people = new Map((await this.employees.activePeople(ctx, db)).map((p) => [p.ref, p.name]));
    const locked = await this.lockedMonths(db);
    const all = [...kept, ...fresh];
    const paired = pairPunches(all);
    /* the dates the file covers (by the local dates of its punches), one day on each side for night shifts */
    const dates = punches.map((p) => p.local.slice(0, 10)).sort();
    const from = addDays(dates[0]!, -1); const to = addDays(dates.at(-1)!, 1);
    const perDay = new Map<string, { ref: string; date: string; minutes: number[]; incomplete: boolean }>();
    const slot = (ref: string, date: string) => { const k = `${ref}|${date}`; let v = perDay.get(k); if (!v) { v = { ref, date, minutes: [], incomplete: false }; perDay.set(k, v); } return v; };
    for (const i of paired.intervals) { const ref = map.get(i.badge); if (ref && i.workDate >= from && i.workDate <= to) slot(ref, i.workDate).minutes.push(i.minutes); }
    for (const l of paired.loose) { const ref = map.get(l.badge); if (ref && l.workDate >= from && l.workDate <= to) slot(ref, l.workDate).incomplete = true; }
    const days = [...perDay.values()].sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref));
    const open = days.filter((d) => !lockedOn(locked, d.date));
    const after = days.filter((d) => lockedOn(locked, d.date));
    const name = (ref: string) => people.get(ref) ?? ref;
    const fileBadges = new Set(badges);
    const summary: ClockSummary = {
      lines: punches.length + rejects.length, punches: punches.length, newPunches: fresh.length, duplicates: punches.length - fresh.length, rejected: rejects.length,
      unknownBadges: badges.filter((b) => !map.has(b)).sort(),
      intervals: paired.intervals.filter((i) => fileBadges.has(i.badge) && i.workDate >= from && i.workDate <= to).length,
      incomplete: paired.loose.filter((l) => fileBadges.has(l.badge) && l.workDate >= from && l.workDate <= to).length,
      people: new Set(days.map((d) => d.ref)).size, days: open.length, afterLock: after.length, from: dates[0]!, to: dates.at(-1)!,
    };
    const result: ClockResult = {
      summary,
      days: open.slice(0, 500).map((d) => ({ ref: d.ref, name: name(d.ref), date: d.date, hours: clockHours(d.minutes), incomplete: d.incomplete })),
      loose: paired.loose.filter((l) => fileBadges.has(l.badge) && l.workDate >= from && l.workDate <= to).slice(0, 200).map((l) => ({ ...l, name: map.has(l.badge) ? name(map.get(l.badge)!) : null })),
      rejects: rejects.slice(0, 200),
      afterLock: after.slice(0, 200).map((d) => ({ ref: d.ref, name: name(d.ref), date: d.date })),
    };
    return { result, fresh, rejects, open, from, to, refs: [...fileRefs], locked };
  }

  async preview(ctx: RequestContext, text: string, m: ClockMapping): Promise<ClockResult> {
    await this.authz.assert(ctx, 'hr.clock.import', COMPANY);
    return (await this.analyse(ctx, this.db(ctx), text, m)).result;
  }

  async import(ctx: RequestContext, fileName: string, text: string, m: ClockMapping): Promise<ClockResult & { id: string }> {
    await this.authz.assert(ctx, 'hr.clock.import', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    const a = await this.analyse(ctx, db, text, m);
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('hr_clock_imports').values({ id: toBin(id), file_name: fileName.slice(0, 200), file_sha256: createHash('sha256').update(text).digest('hex'), mapping: JSON.stringify(m), summary: JSON.stringify(a.result.summary), created_by: toBin(me), updated_by: toBin(me) }).execute();
      for (let i = 0; i < a.fresh.length; i += 500) {
        await trx.insertInto('hr_clock_punches').values(a.fresh.slice(i, i + 500).map((p) => ({ id: toBin(uuidv7()), badge: p.badge, local_time: p.local, time_zone: m.timeZone, at_utc: sqlInstant(p.at), direction: p.direction, import_id: toBin(id), line: p.line, created_by: toBin(me), updated_by: toBin(me) }))).execute();
      }
      for (let i = 0; i < a.rejects.length; i += 500) {
        await trx.insertInto('hr_clock_rejects').values(a.rejects.slice(i, i + 500).map((r) => ({ id: toBin(uuidv7()), import_id: toBin(id), line: r.line, raw: r.raw, reason: r.reason }))).execute();
      }
      await this.writeFacts(trx, a.refs, a.from, a.to, a.open, a.locked, me);
      await this.audit.record(trx, ctx, { action: 'hr.clock.import', objectModule: 'hr', objectType: 'clock-import', objectId: id, changes: { fileName, ...a.result.summary } });
    });
    return { id, ...a.result };
  }

  /* the device facts of these people over [from, to] are replaced by the computed days, except in locked months */
  private async writeFacts(trx: Kysely<any>, refs: string[], from: string, to: string, days: { ref: string; date: string; minutes: number[]; incomplete: boolean }[], locked: readonly string[], me: string) {
    if (!refs.length) return;
    const old = await trx.selectFrom('hr_attendance_facts').select(['id', 'on_date']).where('source', '=', 'device').where('person_ref', 'in', refs).where('on_date', '>=', from).where('on_date', '<=', to).execute();
    const drop = old.filter((r: Row) => !lockedOn(locked, String(r.on_date instanceof Date ? r.on_date.toISOString() : r.on_date).slice(0, 10))).map((r: Row) => r.id);
    if (drop.length) await trx.deleteFrom('hr_attendance_facts').where('id', 'in', drop).execute();
    for (const d of days) {
      await trx.insertInto('hr_attendance_facts').values({ id: toBin(uuidv7()), person_ref: d.ref, on_date: d.date, kind: 'present', hours: d.minutes.length ? clockHours(d.minutes) : null, source: 'device', source_ref: 'device', note: d.incomplete ? 'incomplete' : null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    }
  }

  /* the badges: who each one is, and the badges seen in punches without a person */
  async badges(ctx: RequestContext): Promise<{ items: { badge: string; ref: string | null; name: string | null; punches: number }[]; people: { ref: string; name: string }[] }> {
    await this.authz.assert(ctx, 'hr.clock.import', COMPANY);
    const db = this.db(ctx);
    const map = await this.badgeMap(db);
    const people = await this.employees.activePeople(ctx, db);
    const names = new Map(people.map((p) => [p.ref, p.name]));
    const counts = await db.selectFrom('hr_clock_punches').select(['badge', db.fn.countAll<number>().as('n')]).groupBy('badge').execute();
    const n = new Map(counts.map((c: Row) => [c.badge as string, Number(c.n)]));
    const all = [...new Set([...map.keys(), ...n.keys()])].sort();
    return { items: all.map((b) => ({ badge: b, ref: map.get(b) ?? null, name: map.has(b) ? names.get(map.get(b)!) ?? null : null, punches: n.get(b) ?? 0 })), people: people.map((p) => ({ ref: p.ref, name: p.name })) };
  }

  /* map a badge to a person (or remove its mapping); its kept punches are counted again for that person */
  async setBadge(ctx: RequestContext, badge: string, ref: string | null): Promise<void> {
    await this.authz.assert(ctx, 'hr.clock.import', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    if (ref && !(await this.employees.activePeople(ctx, db)).some((p) => p.ref === ref)) throw new ProblemException(400, 'validation', 'Only active employees', {}, [{ path: 'ref', message: ref }]);
    const before = (await this.badgeMap(db)).get(badge) ?? null;
    const locked = await this.lockedMonths(db);
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_clock_badges').where('badge', '=', badge).execute();
      if (ref) await trx.insertInto('hr_clock_badges').values({ id: toBin(uuidv7()), badge, person_ref: ref, created_by: toBin(me), updated_by: toBin(me) }).execute();
      /* recount the people concerned over the badge's punches */
      const span = await trx.selectFrom('hr_clock_punches').select([trx.fn.min('local_time').as('a'), trx.fn.max('local_time').as('b')]).where('badge', '=', badge).executeTakeFirst();
      if (span?.a) {
        const from = addDays(String(span.a).slice(0, 10), -1); const to = addDays(String(span.b).slice(0, 10), 1);
        const map = new Map((await trx.selectFrom('hr_clock_badges').select(['badge', 'person_ref']).execute()).map((r: Row) => [r.badge as string, r.person_ref as string]));
        const refs = [...new Set([before, ref].filter((x): x is string => !!x))];
        const badges = [...map.entries()].filter(([, r]) => refs.includes(r)).map(([b]) => b);
        const rows = badges.length ? await trx.selectFrom('hr_clock_punches').select(['badge', 'local_time', 'at_utc', 'direction']).where('badge', 'in', badges).where('local_time', '>=', `${addDays(from, -2)}`).where('local_time', '<=', `${addDays(to, 2)}T23:59:59`).execute() : [];
        const paired = pairPunches(rows.map((r: Row) => ({ badge: r.badge, local: r.local_time, at: fromInstant(r.at_utc), direction: r.direction ?? null })));
        const per = new Map<string, { ref: string; date: string; minutes: number[]; incomplete: boolean }>();
        const slot = (r: string, date: string) => { const k = `${r}|${date}`; let v = per.get(k); if (!v) { v = { ref: r, date, minutes: [], incomplete: false }; per.set(k, v); } return v; };
        for (const i of paired.intervals) if (i.workDate >= from && i.workDate <= to) slot(map.get(i.badge)!, i.workDate).minutes.push(i.minutes);
        for (const l of paired.loose) if (l.workDate >= from && l.workDate <= to) slot(map.get(l.badge)!, l.workDate).incomplete = true;
        await this.writeFacts(trx, refs, from, to, [...per.values()].filter((d) => !lockedOn(locked, d.date)), locked, me);
      }
      await this.audit.record(trx, ctx, { action: 'hr.clock.badge', objectModule: 'hr', objectType: 'clock-badge', objectId: uuidv7(), changes: { badge, before, after: ref } });
    });
  }

  /* the imports, newest first, and one import's rejected rows */
  async imports(ctx: RequestContext): Promise<{ items: { id: string; fileName: string; at: string; by: string | null; summary: ClockSummary; mapping: ClockMapping }[] }> {
    await this.authz.assert(ctx, 'hr.clock.import', COMPANY);
    const rows = await this.db(ctx).selectFrom('hr_clock_imports').selectAll().orderBy('created_at', 'desc').limit(50).execute();
    return { items: rows.map((r: Row) => ({ id: fromBin(r.id), fileName: r.file_name, at: String(r.created_at), by: r.created_by ? fromBin(r.created_by) : null, summary: json<ClockSummary>(r.summary), mapping: json<ClockMapping>(r.mapping) })) };
  }
  async rejectsOf(ctx: RequestContext, importId: string): Promise<{ items: ClockReject[] }> {
    await this.authz.assert(ctx, 'hr.clock.import', COMPANY);
    const rows = await this.db(ctx).selectFrom('hr_clock_rejects').select(['line', 'raw', 'reason']).where('import_id', '=', toBin(importId)).orderBy('line').limit(2000).execute();
    return { items: rows.map((r: Row) => ({ line: Number(r.line), raw: r.raw, reason: r.reason })) };
  }
}
