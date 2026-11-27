/* System and security (ADR-043 console): how the platform runs, in figures only. Background work and event delivery
   (jobs), sign-in security (identity), audit chain integrity (audit), usage against limits and releases (platform), and
   the honest state of PAX Intelligence. Nothing here is a company's record: no e-mail, IP address, payload or error text
   reaches this page (the API returns counts by kind only). */
import { useState } from 'react';
import { Activity, Bot, Boxes, CheckCircle2, Clock, Database, KeyRound, Lock, Rocket, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { Badge, BarChart, Button, KpiTile, Legend, Panel, Progress, SERIES, Tabs, TabsContent, TabsList, TabsTrigger, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useToast } from '@/lib/ui';
import { Shell } from '@/shell';
import { EmptyRow, Loaded, PageHeader } from './common';

interface Health {
  release: string; bootAt: string; node: string; uptimeS: number;
  queue: { byStatus: Record<string, number>; due: number; oldestDueAt: string | null; retrying: number; stuck: number; succeeded24h: number; failed24h: { kind: string; count: number; lastAt: string | null }[] };
  outbox: { pending: number; oldestPendingAt: string | null; failing: number; published24h: number; deadLetters: { type: string; count: number }[] };
  security: {
    users: Record<string, number>; lockedNow: number; activeWithMfa: number; sessions: { total: number; mfa: number };
    attempts7d: { kind: string; succeeded: boolean; count: number }[]; failureReasons7d: { reason: string; count: number }[];
    noisySources24h: number; daily: { day: string; ok: number; failed: number }[];
  };
  ai: { module: string | null; providers: string[]; tools: number; companiesSwitchedOn: number };
}
interface Probe { ok: boolean; release: string; node: string; db: { ok: boolean; version?: string } }
interface UsageRow { tenantId: string; name: string; slug: string; status: string; kind: string; accessMode: string; limits: { key: string; used: number; limit: number | null }[] }
interface ReleaseRow { release: string; app: 'api' | 'console'; node: string; modules: string[]; firstBootAt: string; lastBootAt: string; boots: number }
interface AuditCheck { checkedAt: string; items: { tenantId: string; name: string; ok: boolean; seals: number; brokenAt?: number }[] }

const ageMin = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 60_000 : 0);

export function SystemPage() {
  const { t } = useT();
  const route = useRoute();
  const tab = route.query.get('tab') ?? 'health';
  return (
    <Shell crumbs={[{ label: t.nav.systemPage }]}>
      <PageHeader title={t.system.title} sub={t.system.sub} />
      <Tabs value={tab} onValueChange={(v) => navigate('/system', { tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="health">{t.system.tabs.health}</TabsTrigger>
          <TabsTrigger value="security">{t.system.tabs.security}</TabsTrigger>
          <TabsTrigger value="usage">{t.system.tabs.usage}</TabsTrigger>
          <TabsTrigger value="releases">{t.system.tabs.releases}</TabsTrigger>
        </TabsList>
        <div className="pt-4">
          <TabsContent value="health"><HealthTab /></TabsContent>
          <TabsContent value="security"><SecurityTab /></TabsContent>
          <TabsContent value="usage"><UsageTab /></TabsContent>
          <TabsContent value="releases"><ReleasesTab /></TabsContent>
        </div>
      </Tabs>
    </Shell>
  );
}

function useHealth() { return useResource((signal) => api<Health>('GET', '/console/system/health', { signal }), [], ['system']); }

function Row({ label, value, tone }: { label: string; value: React.ReactNode; tone?: Tone }) {
  return (
    <div className="flex items-center gap-3 py-1.5 text-sm">
      <span className="flex-1 text-fg-2">{label}</span>
      <span className={cn('num font-medium', tone === 'danger' && 'text-danger', tone === 'warning' && 'text-warning')}>{value}</span>
    </div>
  );
}

function StateBadge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <Badge tone={tone}>{children}</Badge>;
}

function HealthTab() {
  const { t, fmt, fill } = useT();
  const h = useHealth();
  const probe = useResource((signal) => api<Probe>('GET', '/platform/health', { signal }), []);
  return (
    <Loaded r={h}>{(d) => {
      const q = d.queue, o = d.outbox;
      const failed = q.failed24h.reduce((a, f) => a + f.count, 0);
      const dead = o.deadLetters.reduce((a, f) => a + f.count, 0);
      /* Cron runs every minute: work waiting more than 5 minutes means the runner is behind or stopped */
      const qTone: Tone = q.stuck > 0 || failed > 0 ? 'danger' : ageMin(q.oldestDueAt) > 5 ? 'warning' : 'success';
      const oTone: Tone = dead > 0 ? 'danger' : o.failing > 0 || ageMin(o.oldestPendingAt) > 5 ? 'warning' : 'success';
      const toneText = (tone: Tone) => (tone === 'success' ? t.system.ok : tone === 'warning' ? t.system.behind : t.system.attention);
      return (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile label={t.system.release} value={<span className="text-base" dir="ltr">{d.release}</span>} icon={<Rocket />} sub={fill(t.system.startedAgo, { ago: fmt.ago(d.bootAt) })} onClick={() => navigate('/system', { tab: 'releases' })} />
            <KpiTile label={t.system.database} value={probe.data ? (probe.data.db.ok ? t.system.ok : t.system.attention) : '…'} tone={probe.data && !probe.data.db.ok ? 'danger' : undefined} icon={<Database />}
              sub={<span dir="ltr">{probe.data?.db.version?.split('-')[0] ?? ''}</span>} />
            <KpiTile label={t.system.queue} value={toneText(qTone)} tone={qTone === 'success' ? undefined : qTone} icon={<Clock />} sub={fill(t.system.dueNow, { n: fmt.num(q.due) })} />
            <KpiTile label={t.system.events} value={toneText(oTone)} tone={oTone === 'success' ? undefined : oTone} icon={<Activity />} sub={fill(t.system.pendingN, { n: fmt.num(o.pending) })} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title={t.system.queue} actions={<StateBadge tone={qTone}>{toneText(qTone)}</StateBadge>}>
              <p className="mb-2 text-xs text-fg-2">{t.system.queueHelp}</p>
              <div className="divide-y divide-line">
                <Row label={t.system.due} value={fmt.num(q.due)} />
                <Row label={t.system.oldestDue} value={q.oldestDueAt ? fmt.ago(q.oldestDueAt) : '—'} tone={ageMin(q.oldestDueAt) > 5 ? 'warning' : undefined} />
                <Row label={t.system.retrying} value={fmt.num(q.retrying)} tone={q.retrying ? 'warning' : undefined} />
                <Row label={t.system.stuck} value={fmt.num(q.stuck)} tone={q.stuck ? 'danger' : undefined} />
                <Row label={t.system.succeeded24h} value={fmt.num(q.succeeded24h)} />
                <Row label={t.system.failed24h} value={fmt.num(failed)} tone={failed ? 'danger' : undefined} />
              </div>
              {q.failed24h.length > 0 && (
                <ul className="mt-3 flex flex-col gap-1 rounded-md bg-surface-2 p-2 text-xs">
                  {q.failed24h.map((f) => <li key={f.kind} className="flex gap-2"><span className="flex-1" dir="ltr">{f.kind}</span><span className="num">{fmt.num(f.count)}</span><span className="text-fg-2">{fmt.ago(f.lastAt)}</span></li>)}
                </ul>
              )}
            </Panel>
            <Panel title={t.system.events} actions={<StateBadge tone={oTone}>{toneText(oTone)}</StateBadge>}>
              <p className="mb-2 text-xs text-fg-2">{t.system.eventsHelp}</p>
              <div className="divide-y divide-line">
                <Row label={t.system.pending} value={fmt.num(o.pending)} />
                <Row label={t.system.oldestPending} value={o.oldestPendingAt ? fmt.ago(o.oldestPendingAt) : '—'} tone={ageMin(o.oldestPendingAt) > 5 ? 'warning' : undefined} />
                <Row label={t.system.failing} value={fmt.num(o.failing)} tone={o.failing ? 'warning' : undefined} />
                <Row label={t.system.published24h} value={fmt.num(o.published24h)} />
                <Row label={t.system.deadLetters} value={fmt.num(dead)} tone={dead ? 'danger' : undefined} />
              </div>
              {o.deadLetters.length > 0 && (
                <ul className="mt-3 flex flex-col gap-1 rounded-md bg-surface-2 p-2 text-xs">
                  {o.deadLetters.map((f) => <li key={f.type} className="flex gap-2"><span className="flex-1" dir="ltr">{f.type}</span><span className="num">{fmt.num(f.count)}</span></li>)}
                </ul>
              )}
            </Panel>
          </div>
          <Panel title={t.system.ai} actions={<Badge tone="neutral"><Bot className="size-3" />{t.system.aiOff}</Badge>}>
            <div className="grid gap-x-8 sm:grid-cols-2">
              <div className="divide-y divide-line">
                <Row label={t.system.aiModule} value={<span dir="ltr">{d.ai.module ?? '—'}</span>} />
                <Row label={t.system.aiProviders} value={d.ai.providers.length ? d.ai.providers.join(', ') : t.system.none} />
              </div>
              <div className="divide-y divide-line">
                <Row label={t.system.aiTools} value={fmt.num(d.ai.tools)} />
                <Row label={t.system.aiSwitch} value={fill(t.system.companiesN, { n: fmt.num(d.ai.companiesSwitchedOn) })} />
              </div>
            </div>
            <p className="mt-3 text-xs text-fg-2">{t.system.aiNote}</p>
          </Panel>
          <p className="text-xs text-fg-2">{t.system.privacy}</p>
        </div>
      );
    }}</Loaded>
  );
}

function SecurityTab() {
  const { t, fmt, fill, lang } = useT();
  const h = useHealth();
  const toast = useToast();
  const dayLabel = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian' : lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short' });
  const [check, setCheck] = useState<AuditCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const runCheck = async () => {
    setBusy(true);
    try { setCheck(await api<AuditCheck>('POST', '/console/system/audit-check')); } catch { toast(t.system.checkFailed); } finally { setBusy(false); }
  };
  return (
    <Loaded r={h}>{({ security: s }) => {
      const active = s.users.active ?? 0;
      const mfaPct = active ? Math.round((s.activeWithMfa / active) * 100) : 0;
      const sum = (ok: boolean) => s.attempts7d.filter((a) => a.succeeded === ok && a.kind !== 'reset_request').reduce((x, a) => x + a.count, 0);
      const resets = s.attempts7d.filter((a) => a.kind === 'reset_request').reduce((x, a) => x + a.count, 0);
      const broken = check?.items.filter((i) => !i.ok) ?? [];
      return (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile label={t.system.activeUsers} value={fmt.num(active)} icon={<Users />} sub={fill(t.system.invitedN, { n: fmt.num(s.users.invited ?? 0) })} />
            <KpiTile label={t.system.withMfa} value={`${fmt.num(mfaPct)}${fmt.lang === 'fa' ? '٪' : '%'}`} icon={<KeyRound />} tone={mfaPct < 50 && active > 0 ? 'warning' : undefined}
              sub={fill(t.system.ofN, { a: fmt.num(s.activeWithMfa), b: fmt.num(active) })} />
            <KpiTile label={t.system.sessions} value={fmt.num(s.sessions.total)} icon={<ShieldCheck />} sub={fill(t.system.sessionsMfa, { n: fmt.num(s.sessions.mfa) })} />
            <KpiTile label={t.system.lockedNow} value={fmt.num(s.lockedNow)} icon={<Lock />} tone={s.lockedNow ? 'warning' : undefined} sub={fill(t.system.disabledN, { n: fmt.num((s.users.disabled ?? 0) + (s.users.locked ?? 0)) })} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel title={t.system.signIns14}>
              <BarChart data={s.daily.map((d) => ({ x: d.day, values: [d.ok, d.failed] }))} series={[t.system.succeeded, t.system.failedLabel]} height={200}
                xLabel={(x) => dayLabel.format(new Date(`${x}T12:00:00Z`))} yFormat={(v) => fmt.num(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={t.system.signIns14} />
              <Legend className="mt-2" items={[{ label: t.system.succeeded, color: SERIES[0] }, { label: t.system.failedLabel, color: SERIES[1] }]} />
            </Panel>
            <Panel title={t.system.last7}>
              <div className="divide-y divide-line">
                <Row label={t.system.succeeded} value={fmt.num(sum(true))} />
                <Row label={t.system.failedLabel} value={fmt.num(sum(false))} tone={sum(false) > sum(true) && sum(false) > 10 ? 'warning' : undefined} />
                <Row label={t.system.resets} value={fmt.num(resets)} />
                <Row label={t.system.noisy} value={fmt.num(s.noisySources24h)} tone={s.noisySources24h ? 'warning' : undefined} />
              </div>
              {s.failureReasons7d.length > 0 && (
                <>
                  <p className="mt-3 text-xs font-medium text-fg-2">{t.system.reasons}</p>
                  <ul className="mt-1 flex flex-col gap-1 text-xs">
                    {s.failureReasons7d.sort((a, b) => b.count - a.count).map((r) => <li key={r.reason} className="flex"><span className="flex-1">{(t.system.reason as Record<string, string>)[r.reason] ?? r.reason}</span><span className="num">{fmt.num(r.count)}</span></li>)}
                  </ul>
                </>
              )}
              <p className="mt-3 text-xs text-fg-2">{t.system.noisyHelp}</p>
            </Panel>
          </div>
          <Panel title={t.system.auditTitle} actions={<Button size="sm" variant="secondary" disabled={busy} onClick={runCheck}><ShieldCheck className={cn("size-4", busy && "animate-pulse")} />{t.system.auditRun}</Button>}>
            <p className="text-sm text-fg-2">{t.system.auditHelp}</p>
            {check && (
              <div className="mt-3">
                <p className={cn('flex items-center gap-2 text-sm font-medium', broken.length ? 'text-danger' : 'text-success')}>
                  {broken.length ? <ShieldAlert className="size-4" /> : <CheckCircle2 className="size-4" />}
                  {broken.length ? fill(t.system.auditBroken, { n: fmt.num(broken.length) }) : fill(t.system.auditOk, { n: fmt.num(check.items.length) })}
                  <span className="ms-auto text-xs font-normal text-fg-2">{fmt.dateTime(check.checkedAt)}</span>
                </p>
                <ul className="mt-2 divide-y divide-line rounded-md border border-line text-sm">
                  {check.items.map((i) => (
                    <li key={i.tenantId} className="flex items-center gap-3 px-3 py-1.5">
                      <button type="button" className="min-w-0 flex-1 truncate text-start hover:underline" onClick={() => navigate(`/companies/${i.tenantId}`)}>{i.name}</button>
                      <span className="num text-xs text-fg-2">{fill(t.system.seals, { n: fmt.num(i.seals) })}</span>
                      {i.ok ? <Badge tone="success">{t.system.intact}</Badge> : <Badge tone="danger">{fill(t.system.brokenAt, { n: fmt.num(i.brokenAt ?? 0) })}</Badge>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        </div>
      );
    }}</Loaded>
  );
}

function UsageTab() {
  const { t, fmt } = useT();
  const r = useResource((signal) => api<{ items: UsageRow[] }>('GET', '/console/system/usage', { signal }), [], ['tenants', 'system']);
  const [onlyNear, setOnlyNear] = useState(false);
  const pct = (l: { used: number; limit: number | null }) => (l.limit === null ? 0 : l.limit === 0 ? (l.used > 0 ? 100 : 0) : Math.round((l.used / l.limit) * 100));
  const label = (k: string) => (t.limits as Record<string, string>)[k] ?? k;
  const show = (l: { key: string; used: number; limit: number | null }) => l.used > 0 || (l.limit !== null && l.limit > 0);
  const value = (k: string, v: number) => (k.endsWith('_bytes') ? `${fmt.num(Math.round(v / 1_048_576))} MB` : fmt.num(v));
  return (
    <Loaded r={r}>{({ items }) => {
      const rows = items.map((u) => ({ ...u, limits: u.limits.filter(show), peak: Math.max(0, ...u.limits.filter(show).map(pct)) }))
        .filter((u) => !onlyNear || u.peak >= 80).sort((a, b) => b.peak - a.peak || a.name.localeCompare(b.name));
      return (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-fg-2">{t.system.usageHelp}</p>
            <Button size="sm" variant={onlyNear ? 'primary' : 'secondary'} onClick={() => setOnlyNear((x) => !x)}>{t.system.nearLimit}</Button>
          </div>
          <Panel flush>
            {rows.length === 0 ? <EmptyRow>{t.system.noUsage}</EmptyRow> : (
              <ul className="divide-y divide-line">
                {rows.map((u) => (
                  <li key={u.tenantId} className="grid gap-2 px-4 py-3 md:grid-cols-[220px_minmax(0,1fr)]">
                    <div className="min-w-0">
                      <button type="button" className="truncate text-sm font-medium hover:underline" onClick={() => navigate(`/companies/${u.tenantId}`)}>{u.name}</button>
                      <div className="mt-0.5 flex flex-wrap gap-1 text-2xs"><Badge variant="outline">{(t.kinds as Record<string, string>)[u.kind] ?? u.kind}</Badge><Badge tone={u.accessMode === 'full' ? 'success' : 'warning'}>{(t.status as Record<string, string>)[u.accessMode] ?? u.accessMode}</Badge></div>
                    </div>
                    {u.limits.length === 0 ? <span className="text-xs text-fg-2">{t.system.noUsage}</span> : (
                      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
                        {u.limits.map((l) => {
                          const p = pct(l);
                          return (
                            <div key={l.key} className="min-w-0">
                              <div className="flex gap-2 text-xs"><span className="flex-1 truncate text-fg-2">{label(l.key)}</span><span className="num" dir="ltr">{value(l.key, l.used)} / {l.limit === null ? "∞" : value(l.key, l.limit)}</span></div>
                              <Progress className="mt-1" value={l.limit === null ? 0 : Math.min(100, p)} tone={p >= 100 ? 'danger' : p >= 80 ? 'warning' : 'accent'} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      );
    }}</Loaded>
  );
}

function ReleasesTab() {
  const { t, fmt, fill } = useT();
  const r = useResource((signal) => api<{ current: { release: string; bootAt: string; modules: string[] }; items: ReleaseRow[] }>('GET', '/console/system/releases', { signal }), []);
  return (
    <Loaded r={r}>{({ current, items }) => (
      <div className="flex flex-col gap-4">
        <Panel title={t.system.currentRelease} actions={<Badge tone="success" ><span dir="ltr">{current.release}</span></Badge>}>
          <p className="text-sm text-fg-2">{fill(t.system.startedAt, { at: fmt.dateTime(current.bootAt) })}</p>
          <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-fg-2"><Boxes className="size-3.5" />{fill(t.system.modulesRunning, { n: fmt.num(current.modules.length) })}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" dir="ltr">{current.modules.map((m) => <Badge key={m} variant="outline">{m}</Badge>)}</div>
        </Panel>
        <Panel title={t.system.history} flush>
          {items.length === 0 ? <EmptyRow>{t.system.noHistory}</EmptyRow> : (
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{t.system.release}</th><th>{t.system.app}</th><th>{t.system.firstSeen}</th><th>{t.system.lastStart}</th><th>{t.system.starts}</th><th>Node</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {items.map((x) => (
                    <tr key={`${x.release}-${x.app}`} className="[&>td]:px-3 [&>td]:py-1.5">
                      <td className="font-medium" dir="ltr">{x.release}{x.release === current.release && <Badge className="ms-2" tone="success">{t.system.live}</Badge>}</td>
                      <td>{x.app === 'api' ? t.system.appApi : t.system.appConsole}</td>
                      <td className="text-xs">{fmt.dateTime(x.firstBootAt)}</td><td className="text-xs">{fmt.ago(x.lastBootAt)}</td>
                      <td className="num text-xs">{fmt.num(x.boots)}</td><td className="text-xs" dir="ltr">{x.node}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <p className="text-xs text-fg-2">{t.system.releasesNote}</p>
      </div>
    )}</Loaded>
  );
}
