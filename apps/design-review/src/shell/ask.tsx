/* Ask PAX panel (ADR-019): a docked side panel, separate from search (find a record) and the command palette (do a
   known action). It shows the context it would use and the permissions it respects. CONCEPT: no model is called; the
   answers are scripted samples, and the actions only propose drafts that a person confirms (AI_ACTION_POLICY). */
import { useState } from 'react';
import { ArrowUp, Database, FileText, Lock, Sparkles, X } from 'lucide-react';
import { cn } from '@pax/ui';
import { useL } from '../lib/i18n';
import { COMPANY, project } from '../data/core';
import { Concept } from '../ui/kit';
import { useShell } from './shell';

export function AskPanel({ ctx, projectId }: { ctx: 'owner' | 'company' | 'project'; projectId: string }) {
  const { t, L } = useL();
  const { setAsk } = useShell();
  const p = project(projectId);
  const [msgs, setMsgs] = useState<{ me: boolean; text: string; cite?: string[] }[]>([]);
  const [q, setQ] = useState('');
  const suggestions = ctx === 'project'
    ? [t('چرا پایان پروژه ۶ روز عقب رفت؟', 'Why did the finish move 6 days?', 'Pourquoi la fin a-t-elle glissé de 6 jours ?'), t('فعالیت‌های بحرانی این هفته', 'Critical activities this week', 'Activités critiques cette semaine'), t('پیش‌نویس گزارش ماهانه', 'Draft the monthly report', 'Rédiger le rapport mensuel')]
    : [t('چه چیزی امروز منتظر من است؟', 'What is waiting for me today?', 'Qu’est-ce qui m’attend aujourd’hui ?'), t('پروژه‌های در خطر', 'Projects at risk', 'Projets à risque'), t('پرداخت‌های بالای ۵۰۰ هزار یورو', 'Payments over €500k', 'Paiements > 500 k€')];
  const ask = (text: string) => {
    setMsgs((m) => [...m, { me: true, text }, {
      me: false,
      text: ctx === 'project'
        ? t('پایان RF-2041 به این دلیل ۶ روز عقب رفت که مدت «نصب مبدل‌ها» از ۱۲ به ۱۸ روز رسید و این فعالیت روی مسیر بحرانی است. دو فعالیت پسین آن شناوری صفر دارند.',
          'The RF-2041 finish moved 6 days because “Install heat exchangers” grew from 12 to 18 days and sits on the critical path. Its two successors have zero float.',
          'La fin de RF-2041 a glissé de 6 jours car « Pose des échangeurs » est passée de 12 à 18 jours et se trouve sur le chemin critique. Ses deux successeurs ont une marge nulle.')
        : t('۸ تأیید منتظر شماست؛ ۲ مورد امروز سررسید دارد: پرداخت صورت‌وضعیت ۷ (۴۱۲٬۵۰۰ یورو) و مدرک P&ID واحد ۲۰۰.',
          '8 approvals are waiting for you; 2 are due today: interim payment 7 (€412,500) and the unit 200 P&ID.',
          '8 approbations vous attendent ; 2 arrivent à échéance aujourd’hui : situation 7 (412 500 €) et le P&ID de l’unité 200.'),
      cite: ctx === 'project' ? ['RF-2041 · A-2310', t('برنامه نسخه‌ی ۱۴', 'Schedule v14', 'Planning v14')] : ['PAY-2026-0418', 'DOC-P-1120 R2'],
    }]);
    setQ('');
  };
  return (
    <aside className="fixed inset-y-0 end-0 z-40 flex w-full max-w-[400px] flex-col border-s border-line bg-surface shadow-float md:static md:z-auto md:shadow-none" aria-label="Ask PAX">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="flex size-7 items-center justify-center rounded-md bg-accent-soft text-accent-text"><Sparkles className="size-4" /></span>
        <span className="flex-1 text-sm font-semibold">Ask PAX</span>
        <Concept className="hidden sm:inline-flex">{t('مفهومی', 'Concept', 'Concept')}</Concept>
        <button type="button" onClick={() => setAsk(false)} className="rounded-md p-1.5 hover:bg-surface-2" aria-label={t('بستن', 'Close', 'Fermer')}><X className="size-4" /></button>
      </header>
      <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2 text-[11px]">
        <span className="text-fg-2">{t('زمینه:', 'Context:', 'Contexte :')}</span>
        <span className="rounded bg-surface-2 px-1.5 py-0.5">{L(COMPANY.name)}</span>
        {ctx === 'project' && <span className="ltr rounded bg-surface-2 px-1.5 py-0.5">{p.code}</span>}
        <span className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5"><Lock className="size-3" />{t('فقط داده‌ای که شما می‌بینید', 'Only data you can see', 'Uniquement vos données autorisées')}</span>
      </div>
      <div className="thin-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {msgs.length === 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-fg-2">{t('سؤال بپرسید یا یک پیش‌نویس بخواهید. هر اقدامی پیش از اجرا تأیید شما را می‌خواهد.', 'Ask a question or request a draft. Any action waits for your confirmation.', 'Posez une question ou demandez un brouillon. Toute action attend votre confirmation.')}</p>
            {suggestions.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="rounded-lg border border-line px-3 py-2 text-start text-sm hover:border-accent hover:bg-accent-soft">{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cn('max-w-[90%] rounded-xl px-3 py-2 text-sm', m.me ? 'self-end bg-accent text-on-accent' : 'self-start bg-surface-2 text-fg')}>
            {m.text}
            {m.cite && <div className="mt-2 flex flex-wrap gap-1">{m.cite.map((c) => <span key={c} className="ltr inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-[11px] text-fg-2"><Database className="size-3" />{c}</span>)}</div>}
            {!m.me && <div className="mt-2 flex gap-1.5"><button type="button" className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-[11px]"><FileText className="size-3" />{t('پیش‌نویس یادداشت', 'Draft a note', 'Rédiger une note')}</button></div>}
          </div>
        ))}
      </div>
      <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }}>
        <div className="flex items-end gap-2 rounded-xl border border-line-input bg-surface px-3 py-2 focus-within:border-accent">
          <textarea value={q} onChange={(e) => setQ(e.target.value)} rows={2} placeholder={t('بپرسید…', 'Ask…', 'Demandez…')} className="min-h-10 flex-1 resize-none bg-transparent text-sm outline-none" />
          <button type="submit" aria-label={t('فرستادن', 'Send', 'Envoyer')} className="flex size-7 items-center justify-center rounded-md bg-accent text-on-accent disabled:opacity-40" disabled={!q.trim()}><ArrowUp className="size-4" /></button>
        </div>
        <p className="mt-1.5 text-[11px] text-fg-2">{t('در این پیش‌نمایش هیچ هوش مصنوعی‌ای فراخوانده نمی‌شود؛ پاسخ‌ها نمونه‌اند.', 'No AI is called in this preview; answers are samples.', 'Aucune IA n’est appelée dans cet aperçu ; réponses d’exemple.')}</p>
      </form>
    </aside>
  );
}
