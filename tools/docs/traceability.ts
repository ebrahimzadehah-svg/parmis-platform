/* Writes docs/architecture/REQUIREMENT_TRACEABILITY_MATRIX.md and the register part of
   INDUSTRY_REFERENCE_REGISTER.md from the code registries (@pax/shared standards.ts, profiles.ts), so the documents
   never disagree with what the software enforces and tests. Run: npx tsx tools/docs/traceability.ts */
import { writeFileSync } from 'node:fs';
import { CONTROLS, PROFILE_NAMES, REQUIREMENTS, STANDARDS } from '../../packages/shared/src';

const esc = (s: string) => s.replace(/\|/g, '\\|');
const status = { implemented: 'پیاده‌شده', partial: 'ناقص', planned: 'برنامه‌ریزی‌شده' } as const;
const out: string[] = [
  '# ماتریس ردیابی الزام‌ها (Requirement Traceability Matrix)',
  '',
  '> این سند خودکار از کد ساخته می‌شود (`tools/docs/traceability.ts` از `packages/shared/src/standards.ts` و `profiles.ts`). دستی ویرایش نکنید. نسخه‌ی زنده: کنسول مالک ← «استانداردها و انطباق».',
  '',
  'الزام‌ها به زبان خودمان نوشته شده‌اند، نه نقل متن استاندارد. «پیاده‌شده» یعنی کنترل در سرور اجرا می‌شود و آزمون نام‌برده آن را بررسی می‌کند؛ ادعای انطباق یک سازمان نیست.',
  '',
  '| الزام | ماژول | منبع | کنترل‌ها | کارکردها | آزمون‌ها | شواهد | وضعیت |',
  '|---|---|---|---|---|---|---|---|',
  ...REQUIREMENTS.map((r) => `| **${r.id}** ${esc(r.summary.fa)} | ${r.module} | ${r.standards.map((x) => `${x.id}${x.clause ? ` §${x.clause}` : ''}`).join('، ')} | ${r.controls.map((c) => `\`${c}\``).join('، ') || '—'} | ${esc(r.functions.join('؛ ') || '—')} | ${esc(r.tests.join('؛ ') || '—')} | ${esc(r.evidence)} | ${status[r.status]} |`),
  '',
  '## کنترل‌های پروفایل',
  '',
  '| کنترل | ماژول | از پروفایل | همیشه روشن | همیشه روشن در محل پرخطر | اجرا |',
  '|---|---|---|---|---|---|',
  ...CONTROLS.map((c) => `| \`${c.id}\` ${esc(c.name.fa)} | ${c.module} | ${c.mandatory ? '—' : PROFILE_NAMES[c.from].fa} | ${c.mandatory ?? '—'} | ${c.mandatoryAt?.join('، ') ?? '—'} | ${c.enforced ? 'بله' : 'گام بعد'} |`),
  '',
];
writeFileSync('docs/architecture/REQUIREMENT_TRACEABILITY_MATRIX.md', out.join('\n'));

const reg: string[] = [
  '# دفتر مراجع صنعتی و استانداردها (Industry Reference Register)',
  '',
  '> بخش «مراجع» خودکار از `packages/shared/src/standards.ts` ساخته می‌شود (`tools/docs/traceability.ts`). ویرایش «بررسی‌شده» فقط وقتی است که در تاریخ نوشته‌شده با صفحه‌ی ناشر یا مرجع ملی مقایسه شده باشد. متن هیچ استانداردی نقل نمی‌شود؛ استاندارد پولی پیش از کار تخصصی نسخه‌ی مجاز لازم دارد.',
  '',
  '| مرجع | عنوان | ناشر | نوع | ویرایش | حوزه | ماژول‌ها | بررسی ویرایش |',
  '|---|---|---|---|---|---|---|---|',
  ...STANDARDS.map((s) => `| [${s.id}](${s.url}) | ${esc(s.title)} | ${s.issuer} | ${s.kind} | ${esc(s.edition)}${s.published ? ` (${s.published})` : ''} | ${s.jurisdiction} | ${s.modules.join('، ')} | ${s.verification.status === 'verified' ? `بررسی‌شده ${s.verification.on} — ${esc(s.verification.source ?? '')}` : 'نیازمند بررسی'}${s.verification.note ? ` · ${esc(s.verification.note)}` : ''} |`),
  '',
  '## مراجع نرم‌افزاری برای مقایسه (فقط اسناد عمومی، بدون کپی)',
  '',
  'برای هر ماژول، پیش از ساخت، اسناد عمومی این نرم‌افزارها خوانده و در سند طراحی ماژول با پیوند ثبت می‌شود (MODULE_BENCHMARKING_STANDARD). نام آن‌ها فقط برای سنجش است.',
  '',
  '| حوزه | مراجع |',
  '|---|---|',
  '| ایمنی و محیط زیست (EHS) | Enablon، Sphera، Intelex، Cority، VelocityEHS، Benchmark Gensuite، EcoOnline، SAP EHS، Procore Quality & Safety |',
  '| ایمنی فرایند و مطالعات مهندسی | DNV Safeti / PHAST، BowTieXP، نرم‌افزارهای HAZOP و LOPA |',
  '| کنترل پروژه | Oracle Primavera P6، Microsoft Project |',
  '| مهندسی و کنترل مدارک | Oracle Aconex، AVEVA، Hexagon |',
  '| خرید و زنجیره‌ی تأمین | SAP Ariba، Coupa |',
  '| مالی | SAP، Oracle، Microsoft Dynamics، Sage |',
  '| نگهداری و دارایی | IBM Maximo، SAP PM |',
  '',
];
writeFileSync('docs/architecture/INDUSTRY_REFERENCE_REGISTER.md', reg.join('\n'));
console.log(`traceability: ${REQUIREMENTS.length} requirements, ${CONTROLS.length} controls, ${STANDARDS.length} references`);
