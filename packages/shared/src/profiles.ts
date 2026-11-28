/* Management profiles and their controls (ADR-046; docs/architecture/MANAGEMENT_PROFILES_ARCHITECTURE.md).

   A profile is a configuration preset, not a claim of compliance: Essentials, Professional, Enterprise & High-Risk. It is
   chosen per business module and per level (company, legal entity, operational unit, project); the most specific setting
   wins, but never below
     - a minimum a higher level locked for everything under it, or
     - the risk floor of the place (a refinery or a process plant needs the Enterprise profile for safety, whatever the
       size of the company), or
     - nothing at all for a mandatory control: a legal, safety, security or governance control is on in every profile.
   One engine for the server (which enforces it), the web app (which adapts its screens) and the owner console. */
import type { L3 } from './organization';
import type { OperationalUnitType } from './organization';

const n = (en: string, fr: string, fa: string): L3 => ({ en, fr, fa });

export const MANAGEMENT_PROFILES = ['essentials', 'professional', 'enterprise'] as const;
export type ManagementProfile = (typeof MANAGEMENT_PROFILES)[number];
export const PROFILE_NAMES: Record<ManagementProfile, L3> = {
  essentials: n('PAX Essentials', 'PAX Essentials', 'PAX پایه (Essentials)'),
  professional: n('PAX Professional', 'PAX Professional', 'PAX حرفه‌ای (Professional)'),
  enterprise: n('PAX Enterprise & High-Risk', 'PAX Enterprise & risques majeurs', 'PAX سازمانی و صنایع پرخطر (Enterprise)'),
};
/* with no setting anywhere: today's behaviour of every module */
export const DEFAULT_PROFILE: ManagementProfile = 'professional';
export const rankOf = (p: ManagementProfile) => MANAGEMENT_PROFILES.indexOf(p);
const max = (a: ManagementProfile, b: ManagementProfile) => (rankOf(a) >= rankOf(b) ? a : b);

export const PROFILE_LEVELS = ['company', 'legal-entity', 'operational-unit', 'project'] as const;
export type ProfileLevel = (typeof PROFILE_LEVELS)[number];

/* the modules that take a profile (business modules with behaviour that changes with it) */
export const PROFILED_MODULES = ['hse-quality', 'quality', 'finance', 'site', 'project-controls', 'forms'] as const;
export type ProfiledModule = (typeof PROFILED_MODULES)[number];

export type ControlBasis = 'legal' | 'safety' | 'security' | 'governance';
export interface Control {
  id: string;
  module: ProfiledModule;
  name: L3;
  /* active from this profile up */
  from: ManagementProfile;
  /* on in every profile: why (never switched off by a profile or a lower level) */
  mandatory?: ControlBasis;
  /* place types where it is on whatever the profile (high-risk activity) */
  mandatoryAt?: readonly OperationalUnitType[];
  /* the requirements it serves (standards.ts) */
  requirements?: readonly string[];
  /* built and enforced by the server today, or a design commitment of a later step */
  enforced: boolean;
}

export const CONTROLS: readonly Control[] = [
  /* ---------- finance (ADR-050) ---------- */
  { id: 'finance.independent-posting', module: 'finance', from: 'professional', enforced: true,
    name: n('A voucher is posted by someone other than its author', 'Une écriture est validée par une autre personne que son auteur', 'سند را کسی جز نویسنده‌اش قطعی می‌کند') },
  /* ---------- quality assurance and control (ADR-049) ---------- */
  { id: 'quality.independent-verification', module: 'quality', from: 'professional', enforced: true,
    name: n('Someone other than its requester records an inspection result; someone other than its author approves and verifies a nonconformity; someone other than who did it closes a punch item', 'Une autre personne que le demandeur saisit le résultat ; une autre que l\'auteur approuve et vérifie une non-conformité ; une autre que l\'exécutant clôt une réserve', 'نتیجه‌ی بازرسی را کسی جز درخواست‌کننده ثبت می‌کند؛ تصمیم و راستی‌آزمایی عدم انطباق با کسی جز ثبت‌کننده است؛ پانچ را کسی جز انجام‌دهنده می‌بندد') },
  { id: 'quality.client-concession', module: 'quality', from: 'essentials', mandatory: 'governance', enforced: true,
    name: n('A nonconforming work is kept as it is or repaired only with the client\'s agreement on record', 'Un ouvrage non conforme n\'est conservé ou réparé qu\'avec l\'accord du client enregistré', 'کار نامنطبق فقط با موافقت ثبت‌شده‌ی کارفرما به همان صورت پذیرفته یا تعمیر می‌شود') },
  { id: 'quality.auditor-independence', module: 'quality', from: 'essentials', mandatory: 'governance', enforced: true,
    name: n('An auditor does not audit their own work or area', 'Un auditeur n\'audite pas son propre travail ni son secteur', 'ممیز کار یا حوزه‌ی خودش را ممیزی نمی‌کند') },
  { id: 'quality.hold-points', module: 'quality', from: 'essentials', mandatory: 'governance', enforced: true,
    name: n('A hold point not accepted stops the request of the later points of its work, unless quality control records why', 'Un point d\'arrêt non accepté bloque les points suivants, sauf dérogation motivée de la qualité', 'نقطه‌ی توقفِ پذیرفته‌نشده جلوی درخواست نقطه‌های بعدی را می‌گیرد، مگر کنترل کیفیت دلیلش را ثبت کند') },
  /* ---------- health and safety ---------- */
  { id: 'hse.investigation-before-close', module: 'hse-quality', from: 'essentials', mandatory: 'safety', enforced: true, requirements: ['RQ-OHS-01', 'RQ-OHS-02'],
    name: n('An injury beyond first aid, a permanent harm or a high-potential event is closed only with its investigation and root cause', 'Une blessure au-delà des premiers soins, un dommage permanent ou un événement à haut potentiel ne se clôt qu\'avec son analyse et sa cause racine', 'آسیب فراتر از کمک‌های اولیه، نقص دائم یا رویداد با پتانسیل زیاد فقط با بررسی و علت ریشه‌ای بسته می‌شود') },
  { id: 'hse.actions-verified-before-close', module: 'hse-quality', from: 'essentials', mandatory: 'safety', enforced: true, requirements: ['RQ-OHS-03'],
    name: n('An incident is closed only when every action is verified effective or cancelled with a reason', 'Un incident se clôt seulement quand chaque action est vérifiée efficace ou annulée avec motif', 'حادثه فقط وقتی بسته می‌شود که همه‌ی اقدام‌ها اثربخش تأیید یا با دلیل لغو شده باشند') },
  { id: 'hse.private-medical-data', module: 'hse-quality', from: 'essentials', mandatory: 'security', enforced: true, requirements: ['RQ-PRIV-01'],
    name: n('Medical details of the people affected are kept apart and shown only to the safety officers; in a private case the names too', 'Les données médicales des victimes sont séparées et réservées aux responsables HSE ; dans un cas confidentiel, les noms aussi', 'جزئیات پزشکی افراد آسیب‌دیده جدا نگه داشته و فقط به مسئولان ایمنی نشان داده می‌شود؛ در پرونده‌ی محرمانه، نام‌ها هم') },
  { id: 'hse.hipo-escalation', module: 'hse-quality', from: 'essentials', mandatory: 'safety', enforced: true, requirements: ['RQ-OHS-07'],
    name: n('A high-potential event or a category 1 outcome is always investigated and reviewed by management', 'Un événement à haut potentiel ou une conséquence de catégorie 1 est toujours analysé et revu par la direction', 'رویداد با شدت بالقوه‌ی زیاد یا پیامد رده‌ی ۱ همیشه بررسی می‌شود و به بازبینی مدیریت می‌رود') },
  { id: 'hse.downgrade-justified', module: 'hse-quality', from: 'essentials', mandatory: 'safety', enforced: true, requirements: ['RQ-OHS-06'],
    name: n('Lowering a classification after the assessment needs a written reason, kept in the history; a required investigation stays required', 'Abaisser une classification après évaluation exige un motif écrit, conservé ; une analyse requise le reste', 'پایین آوردن طبقه‌بندی پس از ارزیابی دلیل نوشته می‌خواهد و در سابقه می‌ماند؛ بررسیِ لازم‌شده لازم می‌ماند') },
  { id: 'hse.review-not-investigator', module: 'hse-quality', from: 'essentials', mandatory: 'governance', enforced: true, requirements: ['RQ-OHS-07'],
    name: n('The management review is not done by the leader of the investigation', 'La revue de direction n\'est pas faite par le pilote de l\'analyse', 'بازبینی مدیریت را رئیس تیم بررسی انجام نمی‌دهد') },
  { id: 'hse.management-review', module: 'hse-quality', from: 'enterprise', mandatoryAt: ['refinery', 'process-plant'], enforced: true, requirements: ['RQ-OHS-07'],
    name: n('Every investigated incident goes to a management review before its actions', 'Tout incident analysé passe en revue de direction avant ses actions', 'هر حادثه‌ی بررسی‌شده پیش از اقدام‌ها به بازبینی مدیریت می‌رود') },
  { id: 'hse.immediate-notification', module: 'hse-quality', from: 'essentials', mandatory: 'safety', enforced: true, requirements: ['RQ-OHS-04'],
    name: n('A new incident, a high-risk observation or a stop-work is notified at once to the safety officers and project managers, before any approval', 'Un incident, une observation à risque élevé ou un arrêt de travail est notifié aussitôt, avant toute approbation', 'حادثه‌ی تازه، مشاهده‌ی پرریسک یا توقف کار فوراً، پیش از هر تأییدی، به مسئولان ایمنی و مدیر پروژه اعلان می‌شود') },
  { id: 'hse.independent-verification', module: 'hse-quality', from: 'professional', mandatory: undefined, mandatoryAt: ['refinery', 'process-plant', 'power-plant'], enforced: true, requirements: ['RQ-OHS-03'],
    name: n('The effectiveness of an action is verified by a safety officer who is not its owner', 'L\'efficacité d\'une action est vérifiée par un responsable HSE qui n\'en est pas le responsable', 'اثربخشی اقدام را مسئول ایمنی‌ای تأیید می‌کند که خودش مسئول آن اقدام نیست') },
  { id: 'hse.photo-for-high-risk-close', module: 'hse-quality', from: 'professional', enforced: true, requirements: ['RQ-OHS-05'],
    name: n('A high-risk observation is closed with a photo of the fix', 'Une observation à risque élevé se solde avec une photo de la correction', 'مشاهده‌ی پرریسک فقط با عکس رفع بسته می‌شود') },
  { id: 'hse.formal-investigation-team', module: 'hse-quality', from: 'enterprise', mandatoryAt: ['refinery', 'process-plant'], enforced: true, requirements: ['RQ-OHS-02', 'RQ-OHS-08'],
    name: n('A formal investigation (leader, terms of reference, evidence register, approval) for categories 1 and 2 and high-potential events', 'Analyse formelle (pilote, mandat, registre des preuves, approbation) pour les catégories 1 et 2 et les événements à haut potentiel', 'بررسی رسمی (رئیس تیم، شرح وظایف، دفتر شواهد، تأیید) برای رده‌های ۱ و ۲ و رویدادهای با پتانسیل زیاد') },
  { id: 'hse.process-safety-classification', module: 'hse-quality', from: 'enterprise', mandatoryAt: ['refinery', 'process-plant'], enforced: true, requirements: ['RQ-PSM-01'],
    name: n('Process safety events get a tier (API RP 754 / IOGP 456): suggested from the consequences, confirmed by a person; release thresholds from the company\'s licensed copy', 'Les événements de sécurité des procédés reçoivent un tier suggéré puis confirmé par une personne ; seuils de rejet selon l\'exemplaire sous licence de l\'entreprise', 'رویداد ایمنی فرایند رده می‌گیرد (API RP 754 / IOGP 456): پیشنهاد از پیامدها، تأیید با انسان؛ آستانه‌ی نشت از نسخه‌ی مجاز شرکت') },
  { id: 'hse.root-cause-validated', module: 'hse-quality', from: 'essentials', mandatory: 'safety', enforced: true, requirements: ['RQ-OHS-08'],
    name: n('An investigation is completed only with a root cause a safety officer validated; a hypothesis or a suggestion does not count', 'Une analyse ne s\'achève qu\'avec une cause racine validée par un responsable HSE ; une hypothèse ne compte pas', 'بررسی فقط با علت ریشه‌ای که مسئول ایمنی تأیید کرده کامل می‌شود؛ فرضیه یا پیشنهاد حساب نمی‌شود') },
  { id: 'hse.critical-extension-approval', module: 'hse-quality', from: 'essentials', mandatory: 'governance', enforced: true, requirements: ['RQ-OHS-09'],
    name: n('More time for a high or critical action is approved by a safety officer other than the one who asked', 'Un délai supplémentaire pour une action haute ou critique est approuvé par un autre responsable HSE que le demandeur', 'مهلت بیشتر برای اقدام با اولویت بالا یا بحرانی را مسئول ایمنی‌ای جز درخواست‌کننده تأیید می‌کند') },
  { id: 'hse.action-evidence', module: 'hse-quality', from: 'professional', mandatoryAt: ['refinery', 'process-plant'], enforced: true, requirements: ['RQ-OHS-09'],
    name: n('A high or critical action is marked done with the evidence of its implementation', 'Une action haute ou critique est déclarée faite avec la preuve de sa mise en œuvre', 'اقدام با اولویت بالا یا بحرانی فقط با شواهد اجرا انجام‌شده اعلام می‌شود') },
  /* ---------- daily site reports ---------- */
  { id: 'site.no-self-approval', module: 'site', from: 'essentials', mandatory: 'governance', enforced: true, requirements: ['RQ-GOV-01'],
    name: n('Nobody approves his own daily report, whatever his role', 'Personne n\'approuve son propre rapport journalier, quel que soit son rôle', 'هیچ‌کس گزارش روزانه‌ی خودش را تأیید نمی‌کند، با هر نقشی') },
  { id: 'site.closed-period', module: 'site', from: 'essentials', mandatory: 'governance', enforced: true, requirements: ['RQ-GOV-02'],
    name: n('Nothing is written, sent or approved in a closed reporting period', 'Rien ne s\'écrit, ne s\'envoie ni ne s\'approuve dans une période close', 'در دوره‌ی بسته چیزی نوشته، ارسال یا تأیید نمی‌شود') },
  /* ---------- project controls ---------- */
  { id: 'project-controls.baseline-step-up', module: 'project-controls', from: 'essentials', mandatory: 'governance', enforced: true, requirements: ['RQ-GOV-03'],
    name: n('Setting a baseline and closing a period are sensitive actions (step-up, audit)', 'Fixer une référence et clore une période sont des actions sensibles', 'تعیین مبنا و بستن دوره اقدام حساس است (احراز دوباره و ردپا)') },
  /* ---------- forms ---------- */
  { id: 'forms.no-self-approval', module: 'forms', from: 'essentials', mandatory: 'governance', enforced: true, requirements: ['RQ-GOV-01'],
    name: n('Nobody approves the form he submitted', 'Personne n\'approuve le formulaire qu\'il a soumis', 'هیچ‌کس فرمی را که خودش فرستاده تأیید نمی‌کند') },
];

/* the risk floor of a place, per module: the lowest profile its activity allows */
export const RISK_FLOORS: Partial<Record<ProfiledModule, Partial<Record<OperationalUnitType, ManagementProfile>>>> = {
  'hse-quality': { refinery: 'enterprise', 'process-plant': 'enterprise', 'power-plant': 'professional', factory: 'professional' },
};

/* ---------------------------------------------------------------- resolution */

export interface ProfileSetting { id?: string; module: string; level: ProfileLevel; scopeId: string | null; profile: ManagementProfile; locked: boolean; reason?: string | null }
/* the chain of a place, from the company down: legal entity, operational units (outermost first), project */
export interface ProfileChain { legalEntityId?: string | null; units?: readonly { id: string; type: OperationalUnitType }[]; projectId?: string | null }
export interface ResolvedProfile {
  profile: ManagementProfile;
  /* what decided it */
  chosen: { level: ProfileLevel | 'default'; scopeId: string | null; profile: ManagementProfile };
  /* minimums that raised it */
  floors: { kind: 'locked' | 'risk'; level?: ProfileLevel; scopeId?: string | null; unitType?: OperationalUnitType; profile: ManagementProfile }[];
}

const stepsOf = (c: ProfileChain): { level: ProfileLevel; scopeId: string | null }[] => [
  { level: 'company', scopeId: null },
  ...(c.legalEntityId ? [{ level: 'legal-entity' as const, scopeId: c.legalEntityId }] : []),
  ...(c.units ?? []).map((u) => ({ level: 'operational-unit' as const, scopeId: u.id })),
  ...(c.projectId ? [{ level: 'project' as const, scopeId: c.projectId }] : []),
];

export function resolveProfile(module: string, settings: readonly ProfileSetting[], chain: ProfileChain): ResolvedProfile {
  const steps = stepsOf(chain);
  const mine = settings.filter((s) => s.module === module);
  const at = (l: ProfileLevel, id: string | null) => mine.find((s) => s.level === l && (s.scopeId ?? null) === id);
  let chosen: ResolvedProfile['chosen'] = { level: 'default', scopeId: null, profile: DEFAULT_PROFILE };
  const floors: ResolvedProfile['floors'] = [];
  steps.forEach((st, i) => {
    const s = at(st.level, st.scopeId);
    if (!s) return;
    chosen = { level: st.level, scopeId: st.scopeId, profile: s.profile };
    /* a lock binds what is below it, not the level that set it */
    if (s.locked && i < steps.length - 1) floors.push({ kind: 'locked', level: st.level, scopeId: st.scopeId, profile: s.profile });
  });
  for (const u of chain.units ?? []) { const f = RISK_FLOORS[module as ProfiledModule]?.[u.type]; if (f) floors.push({ kind: 'risk', unitType: u.type, scopeId: u.id, profile: f }); }
  const profile = floors.reduce((p, f) => max(p, f.profile), chosen.profile);
  return { profile, chosen, floors };
}

/* the lowest profile a setting at this step of the chain may take: what the levels above locked, and the risk of the
   places at or above it (a setting at company or legal-entity level is not held back by one risky site below: the
   resolution raises that site anyway) */
export function minimumFor(module: string, settings: readonly ProfileSetting[], chain: ProfileChain, level: ProfileLevel, scopeId: string | null): ManagementProfile {
  const steps = stepsOf(chain);
  const idx = steps.findIndex((s) => s.level === level && s.scopeId === (level === 'company' ? null : scopeId));
  if (idx < 0) return 'essentials';
  let min: ManagementProfile = 'essentials';
  for (const st of steps.slice(0, idx)) { const s = settings.find((x) => x.module === module && x.level === st.level && (x.scopeId ?? null) === st.scopeId); if (s?.locked) min = max(min, s.profile); }
  for (const st of steps.slice(0, idx + 1)) {
    if (st.level !== 'operational-unit') continue;
    const u = chain.units?.find((x) => x.id === st.scopeId);
    const f = u ? RISK_FLOORS[module as ProfiledModule]?.[u.type] : undefined;
    if (f) min = max(min, f);
  }
  return min;
}

/* is a control on, and why */
export function controlState(c: Control, profile: ManagementProfile, unitTypes: readonly OperationalUnitType[] = []): { active: boolean; why: 'mandatory' | 'high-risk' | 'profile' | 'off' } {
  if (c.mandatory) return { active: true, why: 'mandatory' };
  if (c.mandatoryAt?.some((t) => unitTypes.includes(t))) return { active: true, why: 'high-risk' };
  return rankOf(profile) >= rankOf(c.from) ? { active: true, why: 'profile' } : { active: false, why: 'off' };
}
export const controlsOf = (module: string) => CONTROLS.filter((c) => c.module === module);
export const control = (id: string) => CONTROLS.find((c) => c.id === id);
