/* Writes docs/strategy/CAPABILITY_MATRIX.md from packages/shared capabilities.ts (ADR-043). Run: npx vite-node tools/docs/capability-matrix.ts */
import { writeFileSync } from 'node:fs';
import { CAPABILITIES, CAPABILITY_GROUPS, type CapabilityGroup } from '../../packages/shared/src/index';

const TYPE: Record<string, string> = {
  'core-service': 'سرویس هسته', 'business-module': 'ماژول کسب‌وکار', submodule: 'زیرماژول', feature: 'قابلیت', 'add-on': 'افزونه‌ی پیشرفته',
  'industry-extension': 'افزونه‌ی صنعتی', 'industry-suite': 'مجموعه‌ی صنعتی', 'business-suite': 'مجموعه‌ی کسب‌وکار', 'industry-template': 'الگوی صنعتی', 'country-pack': 'بسته‌ی کشور', integration: 'اتصال',
};
const STATUS: Record<string, string> = {
  planned: 'برنامه‌ریزی‌شده', foundation: 'زیرساخت', 'in-development': 'در حال توسعه', 'functional-preview': 'پیش‌نمایش عملیاتی', beta: 'آزمون بتا', validated: 'اعتبارسنجی‌شده', commercial: 'قابل فروش', retired: 'بازنشسته',
};
const name = (id: string) => CAPABILITIES.find((c) => c.id === id)?.name.fa ?? id;
const out: string[] = [
  '# ماتریس قابلیت‌های محصول (Product Capability Matrix)', '',
  '> **تولیدشده از کد** (`packages/shared/src/capabilities.ts`) با `npx vite-node tools/docs/capability-matrix.ts`؛ دستی ویرایش نکنید. ADR-043.', '',
  'سه وضعیت جدا از هم: **توسعه** (اینجا، از کد)، **انتشار** (کنسول، `plat_modules`) و **تجاری** (اقلام فعال کاتالوگ). قابلیت «برنامه‌ریزی‌شده» هیچ صفحه، جدول یا منطقی ندارد و در محیط مشتری دیده نمی‌شود.', '',
  `مجموع: ${CAPABILITIES.length} قابلیت. ` + Object.entries(STATUS).map(([k, v]) => `${v}: ${CAPABILITIES.filter((c) => c.status === k).length}`).filter((x) => !x.endsWith(': 0')).join('، ') + '.', '',
];
for (const g of Object.keys(CAPABILITY_GROUPS) as CapabilityGroup[]) {
  const list = CAPABILITIES.filter((c) => c.group === g);
  if (!list.length) continue;
  out.push(`## ${CAPABILITY_GROUPS[g].fa}`, '', '| شناسه | نام | نوع | وضعیت توسعه | Context | مالک داده | نیاز | اتصال یا شامل |', '|---|---|---|---|---|---|---|---|');
  for (const c of list) {
    const ctx = c.contexts === 'any' ? 'همه' : c.contexts.join('، ');
    const links = [...(c.integrates ?? []), ...(c.includes ?? [])].map(name).join('، ');
    out.push(`| \`${c.id}\` | ${c.parent ? '↳ ' : ''}${c.name.fa} | ${TYPE[c.type]} | ${STATUS[c.status]} | ${c.parent ? '' : ctx} | ${(c.owns ?? []).join('، ')} | ${(c.requires ?? []).map(name).join('، ')} | ${links} |`);
  }
  out.push('');
}
writeFileSync(new URL('../../docs/strategy/CAPABILITY_MATRIX.md', import.meta.url), out.join('\n'));
console.log(`wrote ${CAPABILITIES.length} capabilities`);
