/* The first content of the global library (ADR-054 T-7): a few base checklists, imported once by
   `demo.js library-import` and labelled "system-import". Every one is a DRAFT for validity: no specialist reviewed it,
   it gives no acceptance value of its own (the project's specification or procedure decides) and it names standards
   by reference only, never their text. Later changes go through the owner console and its three people. */
import { FORM_TEMPLATES, hseIncidentProcedure } from '@pax/domain';
import type { SeedItem } from './modules/platform/public-api';

type Item = { id: string; text: string; type: 'pass-fail' | 'yes-no' | 'number' | 'text'; required: boolean; failNote?: boolean; failPhoto?: boolean; failOn?: 'yes' | 'no'; unit?: string | null };
const pf = (id: string, text: string, photo = false): Item => ({ id, text, type: 'pass-fail', required: true, failNote: true, failPhoto: photo });
const note = (id: string, text: string): Item => ({ id, text, type: 'text', required: false });
const meta = (o: Partial<SeedItem['meta']> = {}): SeedItem['meta'] => ({ references: [], jurisdictions: ['INTL'], industries: [], languages: ['en'], dependencies: { modules: ['quality'], items: [] }, reviewDueOn: null, validUntil: null, ...o });
const first = { en: 'First version (initial import, not reviewed by a specialist)', fr: 'Première version (import initial, non revue par un spécialiste)', fa: 'نسخه‌ی نخست (ورود اولیه، بازبینی‌نشده توسط متخصص)' };

export const LIBRARY_SEED: readonly SeedItem[] = [
  {
    key: 'checklist.concrete-pour-readiness', category: 'checklist', payloadType: 'checklist@1', validity: 'draft', changeNote: first,
    title: { en: 'Concrete pour readiness', fr: 'Autorisation de bétonnage', fa: 'آمادگی بتن‌ریزی' },
    summary: { en: 'Checks before a pour is released: formwork, reinforcement, embedded items, logistics. Acceptance values come from the project specification.', fr: 'Vérifications avant de libérer un bétonnage : coffrage, ferraillage, inserts, logistique. Les valeurs d’acceptation viennent du cahier des charges.', fa: 'بررسی‌های پیش از اجازه‌ی بتن‌ریزی: قالب، آرماتور، اقلام مدفون و پشتیبانی. معیار پذیرش از مشخصات فنی پروژه است.' },
    tags: ['concrete', 'pour', 'construction'], industries: ['construction', 'epc'], countries: ['INTL'],
    meta: meta({ industries: ['construction', 'epc'] }),
    payload: { sections: [
      { title: 'Formwork', items: [pf('fw-dimensions', 'Dimensions and levels as per the drawing'), pf('fw-tight', 'Formwork clean, tight and braced'), pf('fw-release', 'Release agent applied')] },
      { title: 'Reinforcement', items: [pf('rb-bars', 'Bar sizes, spacing and laps as per the drawing', true), pf('rb-cover', 'Cover spacers in place for the specified cover', true), pf('rb-ties', 'Bars tied and stable')] },
      { title: 'Embedded items', items: [pf('em-sleeves', 'Sleeves, anchors and conduits in place'), pf('em-mep', 'MEP trades signed off their embedded items')] },
      { title: 'Logistics', items: [pf('lg-mix', 'Mix design approved and ordered'), pf('lg-access', 'Pump or skip access and vibrators ready'), note('lg-remarks', 'Remarks')] },
    ] },
  },
  {
    key: 'checklist.weld-visual-inspection', category: 'checklist', payloadType: 'checklist@1', validity: 'draft', changeNote: first,
    title: { en: 'Visual inspection of welds', fr: 'Contrôle visuel des soudures', fa: 'بازرسی چشمی جوش' },
    summary: { en: 'Visual inspection of fusion welds. Acceptance levels are those of the welding procedure and the project specification.', fr: 'Contrôle visuel des soudures par fusion. Les niveaux d’acceptation sont ceux du DMOS et du cahier des charges.', fa: 'بازرسی چشمی جوش‌های ذوبی. سطح پذیرش همان دستورالعمل جوشکاری و مشخصات پروژه است.' },
    tags: ['welding', 'inspection', 'ndt'], industries: ['oil-gas', 'petrochemical', 'construction', 'manufacturing'], countries: ['INTL'],
    meta: meta({ references: [{ standard: 'ISO 17637', edition: null, clause: null }], industries: ['oil-gas', 'petrochemical', 'construction', 'manufacturing'] }),
    payload: { sections: [
      { title: 'Before inspection', items: [pf('pre-wps', 'Welding procedure and welder qualification identified'), pf('pre-light', 'Lighting and access suitable for visual inspection')] },
      { title: 'Weld', items: [pf('wd-cracks', 'No surface cracks', true), pf('wd-undercut', 'Undercut within the acceptance level', true), pf('wd-profile', 'Weld profile and reinforcement within the acceptance level'), pf('wd-spatter', 'Spatter and arc strikes removed')] },
      { title: 'Record', items: [{ id: 'rc-id', text: 'Weld number', type: 'text', required: true }, note('rc-remarks', 'Remarks')] },
    ] },
  },
  {
    key: 'checklist.scaffold-inspection', category: 'checklist', payloadType: 'checklist@1', validity: 'draft', changeNote: first,
    title: { en: 'Scaffold inspection before use', fr: 'Inspection d’échafaudage avant utilisation', fa: 'بازرسی داربست پیش از استفاده' },
    summary: { en: 'Inspection of a scaffold before it is used and after any change or bad weather.', fr: 'Inspection d’un échafaudage avant utilisation et après toute modification ou intempérie.', fa: 'بازرسی داربست پیش از استفاده و پس از هر تغییر یا هوای نامساعد.' },
    tags: ['scaffold', 'work-at-height', 'safety'], industries: ['construction', 'oil-gas', 'petrochemical', 'manufacturing'], countries: ['INTL'],
    meta: meta({ references: [{ standard: 'EN 12811-1', edition: null, clause: null }], industries: ['construction', 'oil-gas', 'petrochemical', 'manufacturing'] }),
    payload: { sections: [
      { title: 'Foundation and structure', items: [pf('st-base', 'Base plates and sole boards on firm ground'), pf('st-plumb', 'Standards plumb, ledgers level'), pf('st-ties', 'Ties and bracing in place', true)] },
      { title: 'Working platform', items: [pf('wp-boards', 'Platform fully boarded, no gaps'), pf('wp-guard', 'Guardrails at every open edge', true), pf('wp-toe', 'Toe boards in place', true), pf('wp-access', 'Safe access (ladder or stairs)')] },
      { title: 'Status', items: [{ id: 'tg-tag', text: 'Scaffold tag shows the inspection', type: 'yes-no', required: true, failOn: 'no', failNote: true }, note('tg-remarks', 'Remarks')] },
    ] },
  },
  {
    key: 'checklist.material-receiving', category: 'checklist', payloadType: 'checklist@1', validity: 'draft', changeNote: first,
    title: { en: 'Receiving inspection of materials', fr: 'Contrôle de réception des matériaux', fa: 'بازرسی دریافت کالا' },
    summary: { en: 'Checks at delivery: documents, certificates, identification and condition.', fr: 'Vérifications à la livraison : documents, certificats, identification et état.', fa: 'بررسی‌های هنگام تحویل: مدارک، گواهی‌ها، شناسایی و وضعیت ظاهری.' },
    tags: ['receiving', 'materials', 'certificates'], industries: ['construction', 'epc', 'manufacturing', 'trade'], countries: ['INTL'],
    meta: meta({ references: [{ standard: 'EN 10204', edition: null, clause: null }], industries: ['construction', 'epc', 'manufacturing', 'trade'] }),
    payload: { sections: [
      { title: 'Documents', items: [pf('dc-po', 'Delivery note matches the purchase order'), pf('dc-cert', 'Inspection certificate of the type required by the order', true)] },
      { title: 'Material', items: [pf('mt-marking', 'Marking and heat numbers match the certificate', true), pf('mt-condition', 'No damage, corrosion or contamination', true), pf('mt-qty', 'Quantity as delivered')] },
      { title: 'Decision', items: [note('dn-remarks', 'Remarks')] },
    ] },
  },
];

/* ADR-054 C-2: the ready-made forms of PAX, one library item each (form.<key>), with the fields of this build as version 1.
   A company's first use of a form adopts this version (recorded); a later version is offered, never applied by itself. */
const GROUP = {
  internal: { en: 'Internal form of the company: filled in, approved on its route, printed and filed.', fr: 'Formulaire interne de l’entreprise : rempli, approuvé sur son circuit, imprimé et classé.', fa: 'فرم داخلی شرکت: پر می‌شود، در مسیر تأیید خود تأیید، چاپ و بایگانی می‌شود.' },
  client: { en: 'Form exchanged with the client or the consultant: sent, answered with a code or a result, and kept with its revisions.', fr: 'Formulaire échangé avec le client ou le maître d’œuvre : envoyé, répondu par un code ou un résultat, et conservé avec ses révisions.', fa: 'فرم مکاتبه با کارفرما یا مشاور: ارسال می‌شود، با کد یا نتیجه پاسخ می‌گیرد و با ویرایش‌هایش نگه داشته می‌شود.' },
} as const;
const formFirst = { en: 'First version (the ready-made form of PAX, not reviewed by a specialist)', fr: 'Première version (formulaire prêt à l’emploi de PAX, non revu par un spécialiste)', fa: 'نسخه‌ی نخست (فرم آماده‌ی PAX، بازبینی‌نشده توسط متخصص)' };
export const LIBRARY_FORMS_SEED: readonly SeedItem[] = FORM_TEMPLATES.map((t): SeedItem => ({
  key: `form.${t.key}`, category: 'form', payloadType: 'form@1', validity: 'draft', changeNote: formFirst,
  title: { fa: t.name.fa, en: t.name.en, fr: t.name.fr }, summary: { ...GROUP[t.group] },
  tags: [t.group, t.owner], industries: [], countries: ['INTL'],
  meta: meta({ languages: ['fa', 'en', 'fr'], dependencies: { modules: ['forms'], items: [] } }),
  payload: { templateKey: t.key, definition: t.definition },
}));

/* ADR-054 C-3: the ready-made incident procedures of PAX, one per management profile (procedure.<key>), version 1.
   A company's first incident under a profile adopts its version (recorded); a later version is offered, never applied. */
const PROFILE_NAME = {
  essentials: { en: 'essentials', fr: 'essentiel', fa: 'پایه' },
  professional: { en: 'professional', fr: 'professionnel', fa: 'حرفه‌ای' },
  enterprise: { en: 'enterprise', fr: 'entreprise', fa: 'سازمانی' },
} as const;
const procFirst = { en: 'First version (the ready-made procedure of PAX, not reviewed by a specialist)', fr: 'Première version (procédure prête à l’emploi de PAX, non revue par un spécialiste)', fa: 'نسخه‌ی نخست (رویه‌ی آماده‌ی PAX، بازبینی‌نشده توسط متخصص)' };
export const LIBRARY_PROCEDURES_SEED: readonly SeedItem[] = (['essentials', 'professional', 'enterprise'] as const).map((k): SeedItem => ({
  key: `procedure.hse-quality.incident.${k}`, category: 'procedure', payloadType: 'procedure@1', validity: 'draft', changeNote: procFirst,
  title: { en: `Incident management (${PROFILE_NAME[k].en})`, fr: `Gestion des incidents (${PROFILE_NAME[k].fr})`, fa: `مدیریت حادثه (${PROFILE_NAME[k].fa})` },
  summary: {
    en: 'From the report to closure: assessment, containment, notification duties, investigation to the root cause, actions and their effectiveness, with deadlines and escalation. Deadlines that the law sets are checked against your country.',
    fr: 'Du signalement à la clôture : évaluation, mesures conservatoires, obligations de déclaration, analyse des causes, actions et leur efficacité, avec délais et escalade. Les délais légaux sont à vérifier pour votre pays.',
    fa: 'از گزارش تا بستن: ارزیابی، کنترل فوری، تکلیف‌های گزارش‌دهی، بررسی تا علت ریشه‌ای، اقدام‌ها و اثربخشی آن‌ها، با مهلت و ارجاع. مهلت‌های قانونی را برای کشور خود بررسی کنید.',
  },
  tags: ['incident', 'hse', k], industries: [], countries: ['INTL'],
  meta: meta({ languages: ['fa', 'en', 'fr'], dependencies: { modules: ['hse-quality'], items: [] } }),
  payload: { procKey: `hse-quality.incident.${k}`, graph: hseIncidentProcedure(k) },
}));

