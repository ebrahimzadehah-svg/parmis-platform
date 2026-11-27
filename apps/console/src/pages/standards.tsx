/* Standards and compliance (ADR-046; docs/architecture/STANDARDS_AND_COMPLIANCE_ARCHITECTURE.md): the reference register
   (edition, issuer, jurisdiction, link, whether the edition was checked against an authoritative page and when), the
   requirement traceability matrix (requirement in our words → controls → functions → tests → evidence, with status) and
   the controls of the management profiles. Read from the code registries (@pax/shared standards.ts, profiles.ts), so
   what the owner sees is exactly what the software enforces and tests. No text of any standard is reproduced. */
import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Badge, Panel, Segmented, type Tone } from '@pax/ui';
import { CONTROLS, MANAGEMENT_PROFILES, PROFILE_NAMES, REQUIREMENTS, STANDARDS } from '@pax/shared';
import { useT } from '@/lib/i18n';
import { Shell } from '@/shell';
import { PageHeader } from './common';

const STATUS_TONE: Record<string, Tone> = { implemented: 'success', partial: 'warning', planned: 'neutral' };
const TH = '[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium';

export function StandardsPage() {
  const { t, lang } = useT();
  const s = t.std;
  const [view, setView] = useState<'register' | 'matrix' | 'controls'>('register');
  return (
    <Shell crumbs={[{ label: t.nav.standards }]}>
      <PageHeader title={s.title} sub={s.sub} />
      <div className="mb-4"><Segmented ariaLabel={s.title} value={view} onChange={setView} options={[{ value: 'register', label: s.views.register }, { value: 'matrix', label: s.views.matrix }, { value: 'controls', label: s.views.controls }]} /></div>
      {view === 'register' && (
        <Panel flush>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{s.ref}</th><th>{s.edition}</th><th>{s.kind}</th><th>{s.jurisdiction}</th><th>{s.modules}</th><th>{s.check}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">
                {STANDARDS.map((x) => (
                  <tr key={x.id} className="align-top [&>td]:px-3 [&>td]:py-2">
                    <td className="text-xs"><p className="font-medium" dir="ltr">{x.id}</p><p className="text-fg-2" dir="ltr">{x.title}</p><p className="text-2xs text-fg-3">{x.issuer}</p></td>
                    <td className="text-xs" dir="ltr">{x.edition}{x.published && <p className="text-2xs text-fg-3">{x.published}</p>}</td>
                    <td className="text-xs">{(s.kinds as Record<string, string>)[x.kind]}</td>
                    <td className="text-xs" dir="ltr">{x.jurisdiction}</td>
                    <td className="text-xs" dir="ltr">{x.modules.join(', ')}</td>
                    <td className="text-xs">{x.verification.status === 'verified' ? <Badge tone="success">{s.verified}</Badge> : <Badge tone="warning">{s.toVerify}</Badge>}
                      {x.verification.on && <p className="mt-1 text-2xs text-fg-2" dir="ltr">{x.verification.on} · {x.verification.source}</p>}
                      {x.verification.note && <p className="mt-1 text-2xs text-fg-2" dir="ltr">{x.verification.note}</p>}</td>
                    <td><a href={x.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs text-accent hover:underline"><ExternalLink className="size-3" />{s.open}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-3 py-2 text-xs text-fg-2">{s.registerNote}</p>
        </Panel>
      )}
      {view === 'matrix' && (
        <Panel flush>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{s.requirement}</th><th>{s.sources}</th><th>{s.controlsCol}</th><th>{s.functions}</th><th>{s.tests}</th><th>{s.evidence}</th><th>{s.status}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {REQUIREMENTS.map((r) => (
                  <tr key={r.id} className="align-top [&>td]:px-3 [&>td]:py-2 [&>td]:text-xs">
                    <td><p className="font-medium" dir="ltr">{r.id} · {r.module}</p><p>{r.summary[lang]}</p><p className="text-2xs text-fg-3">{s.owner}: {r.owner} · {(s.verification as Record<string, string>)[r.verification]}</p></td>
                    <td dir="ltr">{r.standards.map((x) => `${x.id}${x.clause ? ` §${x.clause}` : ''}`).join(', ')}</td>
                    <td dir="ltr">{r.controls.join(', ') || '—'}</td>
                    <td dir="ltr" className="text-fg-2">{r.functions.join('; ') || '—'}</td>
                    <td dir="ltr" className="text-fg-2">{r.tests.length ? <ul className="list-disc ps-4">{r.tests.map((x) => <li key={x}>{x}</li>)}</ul> : '—'}</td>
                    <td dir="ltr" className="text-fg-2">{r.evidence}</td>
                    <td><Badge tone={STATUS_TONE[r.status]}>{(s.statuses as Record<string, string>)[r.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-3 py-2 text-xs text-fg-2">{s.matrixNote}</p>
        </Panel>
      )}
      {view === 'controls' && (
        <Panel flush>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{s.control}</th><th>{s.module}</th><th>{s.from}</th><th>{s.mandatory}</th><th>{s.highRisk}</th><th>{s.status}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {CONTROLS.map((c) => (
                  <tr key={c.id} className="align-top [&>td]:px-3 [&>td]:py-2 [&>td]:text-xs">
                    <td><p className="font-medium" dir="ltr">{c.id}</p><p>{c.name[lang]}</p></td>
                    <td dir="ltr">{c.module}</td>
                    <td>{c.mandatory ? '—' : PROFILE_NAMES[c.from][lang]}</td>
                    <td>{c.mandatory ? <Badge tone="danger">{(s.basis as Record<string, string>)[c.mandatory]}</Badge> : '—'}</td>
                    <td dir="ltr">{c.mandatoryAt?.join(', ') || '—'}</td>
                    <td>{c.enforced ? <Badge tone="success">{s.enforced}</Badge> : <Badge tone="neutral">{s.planned}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-3 py-2 text-xs text-fg-2">{s.controlsNote.replace('{p}', MANAGEMENT_PROFILES.map((p) => PROFILE_NAMES[p][lang]).join(' · '))}</p>
        </Panel>
      )}
    </Shell>
  );
}
