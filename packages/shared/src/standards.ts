/* Standards and compliance register, and the requirement traceability matrix (ADR-046;
   docs/architecture/STANDARDS_AND_COMPLIANCE_ARCHITECTURE.md). Only references and our own one-line summaries: no text
   of a standard is copied. An edition is "verified" only when it was checked against the issuer's or a national
   standards body's page on the date given; otherwise "to-verify". Applicability is per customer (jurisdiction,
   activity, contract): this register never declares a company compliant. */
import type { L3 } from './organization';

const n = (en: string, fr: string, fa: string): L3 => ({ en, fr, fa });

export const REFERENCE_KINDS = ['international-standard', 'national-regulation', 'european-regulation', 'industry-practice', 'contractual', 'client', 'corporate-procedure', 'internal-rule'] as const;
export type ReferenceKind = (typeof REFERENCE_KINDS)[number];

export interface StandardRef {
  id: string; title: string; issuer: string; kind: ReferenceKind;
  edition: string; published?: string; effective?: string;
  jurisdiction: 'international' | 'EU' | 'FR' | 'US' | 'IR'; industries: readonly string[] | 'all';
  url: string;
  /* edition checked against an authoritative page on that date */
  verification: { status: 'verified' | 'to-verify'; on?: string; source?: string; note?: string };
  modules: readonly string[];
}

export const STANDARDS: readonly StandardRef[] = [
  { id: 'ISO-45001', title: 'Occupational health and safety management systems — Requirements with guidance for use', issuer: 'ISO', kind: 'international-standard', edition: 'ISO 45001:2018 + Amd 1:2024 (climate action changes)', published: '2018-03', jurisdiction: 'international', industries: 'all',
    url: 'https://www.iso.org/standard/88428.html', verification: { status: 'verified', on: '2026-11-27', source: 'iso.org (amendment page); BSI lists it as current', note: 'A next edition (ISO/DIS 45001) is under development: watch it.' }, modules: ['hse-quality'] },
  { id: 'ISO-14001', title: 'Environmental management systems — Requirements with guidance for use', issuer: 'ISO', kind: 'international-standard', edition: 'ISO 14001:2026', published: '2026-04', jurisdiction: 'international', industries: 'all',
    url: 'https://www.iso.org/news/2026/04/iso-14001-2026-published', verification: { status: 'verified', on: '2026-11-27', source: 'iso.org news, April 2026', note: 'Replaces the 2015 edition; three-year transition for certificates.' }, modules: ['hse-quality'] },
  { id: 'ISO-9001', title: 'Quality management systems — Requirements', issuer: 'ISO', kind: 'international-standard', edition: '2015 edition; a 2026 edition reported', jurisdiction: 'international', industries: 'all',
    url: 'https://www.iso.org/standard/62085.html', verification: { status: 'to-verify', note: 'Sources disagree on whether ISO 9001:2026 is published; confirm on iso.org before H-2 (quality).' }, modules: ['hse-quality'] },
  { id: 'OSHA-1904', title: 'Recording and reporting occupational injuries and illnesses (29 CFR 1904)', issuer: 'US OSHA', kind: 'national-regulation', edition: 'current eCFR', jurisdiction: 'US', industries: 'all',
    url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1904/1904.7', verification: { status: 'verified', on: '2026-11-27', source: 'osha.gov, 1904.7 general recording criteria' }, modules: ['hse-quality'] },
  { id: 'API-RP-754', title: 'Process Safety Performance Indicators for the Refining and Petrochemical Industries', issuer: 'API', kind: 'industry-practice', edition: '3rd edition', published: '2021-08', jurisdiction: 'international', industries: ['refining', 'petrochemical', 'chemical'],
    url: 'https://api.org/oil-and-natural-gas/health-and-safety/refinery-and-plant-safety/process-safety/process-safety-standards/rp-754', verification: { status: 'verified', on: '2026-11-27', source: 'api.org RP 754 page', note: 'Sold by API. Read on 2026-11-27 (provided by the owner): API fact sheet (Sept 2021) and API webinar slides (2024, via ARPEL) giving the Tier 1/2 consequence structure and the PSE rate per 200,000 hours. Threshold quantities (Table 1) are not in them: the release threshold is decided by the company against its licensed copy.' }, modules: ['hse-quality'] },
  { id: 'IOGP-456', title: 'Process safety — Recommended practice on key performance indicators', issuer: 'IOGP', kind: 'industry-practice', edition: 'Report 456, 3rd edition (v3.00)', published: '2023-05', jurisdiction: 'international', industries: ['oil-gas'],
    url: 'https://www.iogp.org/bookstore/product/process-safety-recommended-practice-on-key-performance-indicators/', verification: { status: 'verified', on: '2026-11-27', source: 'IOGP document library (latest version 3.00)', note: 'Aligned with API RP 754.' }, modules: ['hse-quality'] },
  { id: 'ISO-31000', title: 'Risk management — Guidelines', issuer: 'ISO', kind: 'international-standard', edition: '2018', jurisdiction: 'international', industries: 'all', url: 'https://www.iso.org/standard/65694.html', verification: { status: 'to-verify' }, modules: ['risk'] },
  { id: 'ISO-19011', title: 'Guidelines for auditing management systems', issuer: 'ISO', kind: 'international-standard', edition: '2018', jurisdiction: 'international', industries: 'all', url: 'https://www.iso.org/standard/70017.html', verification: { status: 'to-verify' }, modules: ['hse-quality'] },
  { id: 'GDPR', title: 'General Data Protection Regulation (EU) 2016/679', issuer: 'European Union', kind: 'european-regulation', edition: 'Regulation (EU) 2016/679', effective: '2018-05-25', jurisdiction: 'EU', industries: 'all',
    url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj', verification: { status: 'to-verify', note: 'Health data is a special category (Art. 9): applies to injury records.' }, modules: ['hse-quality', 'hr', 'identity'] },
  { id: 'FR-CODE-TRAVAIL', title: 'Code du travail — santé et sécurité au travail (partie 4)', issuer: 'République française', kind: 'national-regulation', edition: 'current', jurisdiction: 'FR', industries: 'all', url: 'https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006072050/', verification: { status: 'to-verify', note: 'Country pack FR: declarations of work accidents, document unique.' }, modules: ['hse-quality', 'hr'] },
  { id: 'PMI-PMBOK', title: 'A Guide to the Project Management Body of Knowledge', issuer: 'PMI', kind: 'industry-practice', edition: '7th edition', jurisdiction: 'international', industries: 'all', url: 'https://www.pmi.org/standards/pmbok', verification: { status: 'to-verify' }, modules: ['project-controls'] },
  { id: 'AACE', title: 'AACE International Recommended Practices (planning, scheduling, earned value)', issuer: 'AACE International', kind: 'industry-practice', edition: 'per practice', jurisdiction: 'international', industries: 'all', url: 'https://web.aacei.org/resources/publications/recommended-practices', verification: { status: 'to-verify' }, modules: ['project-controls'] },
];

/* A requirement in our own words, traced to the software: controls (profiles.ts), functions, tests, evidence */
export interface Requirement {
  id: string; standards: readonly { id: string; clause?: string }[];
  summary: L3; module: string; workflow?: string;
  controls: readonly string[]; functions: readonly string[];
  tests: readonly string[];
  evidence: string;
  owner: string; verification: 'selftest' | 'unit-test' | 'review' | 'specialist-review';
  status: 'implemented' | 'partial' | 'planned';
}

export const REQUIREMENTS: readonly Requirement[] = [
  { id: 'RQ-OHS-01', standards: [{ id: 'OSHA-1904', clause: '1904.7' }], module: 'hse-quality', workflow: 'incident',
    summary: n('Classify an injury by its outcome (first aid, medical treatment, restricted work, days away, death); count recordable and lost-time cases per case, never per report', 'Classer une blessure selon sa conséquence ; compter les cas déclarables et avec arrêt par cas, jamais par rapport', 'آسیب بر حسب پیامد طبقه‌بندی شود؛ موارد قابل ثبت و منجر به غیبت هر حادثه یک بار شمرده شود، نه هر گزارش'),
    controls: ['hse.investigation-before-close'], functions: ['@pax/domain hse.isRecordable, isLti, hseStats', 'HseService.dashboard'],
    tests: ['domain: classification (OSHA 1904.7)', 'domain: one injury with days on several reports is one LTI case', 'selftest: hse: one lost-time case, recordable, counted once'], evidence: 'hse_incidents.injury_class, days_away; audit hse.incident.*', owner: 'HSE officer', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-OHS-02', standards: [{ id: 'ISO-45001', clause: '10.2' }], module: 'hse-quality', workflow: 'investigation',
    summary: n('Investigate incidents with the workers involved, find the causes and decide the actions', 'Analyser les incidents avec les travailleurs concernés, trouver les causes et décider des actions', 'حوادث با مشارکت کارکنان بررسی، علت‌ها پیدا و اقدام‌ها تعیین شود'),
    controls: ['hse.investigation-before-close', 'hse.formal-investigation-team'], functions: ['HseService.investigate', 'HseService.closeIncident'],
    tests: ['selftest: hse: the reporter does not investigate; nothing is closed before its investigation'], evidence: 'hse_incidents.investigation (method, whys, root causes, team); audit hse.incident.investigated', owner: 'HSE officer', verification: 'selftest', status: 'partial' },
  { id: 'RQ-OHS-03', standards: [{ id: 'ISO-45001', clause: '10.2' }], module: 'hse-quality', workflow: 'capa',
    summary: n('Review the effectiveness of every corrective action before closing', 'Revoir l\'efficacité de chaque action corrective avant de clore', 'اثربخشی هر اقدام اصلاحی پیش از بستن بازبینی شود'),
    controls: ['hse.actions-verified-before-close', 'hse.independent-verification'], functions: ['HseService.actionStep', 'HseService.closeIncident'],
    tests: ['selftest: hse: an incident with an action not verified stays open', 'selftest: hse: the owner marks his action done, never verifies it', 'selftest: profiles: Essentials lets a safety officer verify his own action'], evidence: 'hse_actions.history; audit hse.action.*', owner: 'HSE officer', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-OHS-04', standards: [{ id: 'ISO-45001', clause: '8.2' }], module: 'hse-quality', workflow: 'incident',
    summary: n('Alert the responsible people at once; no routine approval delays an alert', 'Alerter aussitôt les responsables ; aucune approbation ne retarde une alerte', 'افراد مسئول فوراً باخبر شوند؛ هیچ تأییدی اعلان را عقب نیندازد'),
    controls: ['hse.immediate-notification'], functions: ['HseService.createIncident', 'HseService.createObservation'],
    tests: ['selftest: hse: any project member reports an incident; it is numbered and the safety officer hears of it at once'], evidence: 'ntf_notifications kind hse.incident', owner: 'HSE officer', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-OHS-05', standards: [{ id: 'ISO-45001', clause: '6.1.2' }], module: 'hse-quality', workflow: 'observation',
    summary: n('Record hazards seen on site and the evidence of their correction', 'Enregistrer les dangers observés et la preuve de leur correction', 'خطرهای دیده‌شده و شواهد رفعشان ثبت شود'),
    controls: ['hse.photo-for-high-risk-close'], functions: ['HseService.createObservation', 'HseService.closeObservation'],
    tests: ['selftest: hse: a high risk is closed with a photo of the fix'], evidence: 'hse_observations; documents links (photo, attachment)', owner: 'Assignee, HSE officer', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-PSM-01', standards: [{ id: 'API-RP-754' }, { id: 'IOGP-456' }], module: 'hse-quality', workflow: 'process-safety-event',
    summary: n('Give process safety events a tier from their consequences, confirmed by a person; count Tier 1 and 2 per 200,000 hours', 'Attribuer un tier aux événements de sécurité des procédés, confirmé par une personne ; taux par 200 000 heures', 'به رویداد ایمنی فرایند بر اساس پیامد رده داده شود و انسان تأیید کند؛ نرخ Tier 1 و 2 در هر ۲۰۰ هزار ساعت'),
    controls: ['hse.process-safety-classification'], functions: ['@pax/domain suggestTier, hseStats.pse', 'IncidentService.saveProcessSafety'], tests: ['domain: process safety tier (a suggestion a person confirms)', 'selftest: case: a loss of containment with a lost-time injury is suggested Tier 1 and counted once confirmed'], evidence: 'hse_incidents.process_safety; hse_incident_history kind process-safety', owner: 'Process safety engineer', verification: 'specialist-review', status: 'partial' },
  { id: 'RQ-OHS-06', standards: [{ id: 'ISO-45001', clause: '10.2' }, { id: 'IOGP-456' }], module: 'hse-quality', workflow: 'classification',
    summary: n('Assess what happened and what could have happened separately; keep every change of classification with its reason', 'Évaluer séparément ce qui s\'est passé et ce qui aurait pu se passer ; tracer chaque changement avec son motif', 'آنچه رخ داد و آنچه می‌توانست رخ دهد جدا ارزیابی شود؛ هر تغییر طبقه‌بندی با دلیل ثبت شود'),
    controls: ['hse.downgrade-justified'], functions: ['@pax/domain isDowngrade, requiresInvestigation', 'IncidentService.classify'], tests: ['domain: lowering any dimension after the assessment is a downgrade', 'selftest: case: lowering the potential after the assessment needs a reason and keeps the investigation required'], evidence: 'hse_incident_history kind classification', owner: 'HSE officer', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-OHS-07', standards: [{ id: 'ISO-45001', clause: '5.1' }, { id: 'ISO-45001', clause: '10.2' }], module: 'hse-quality', workflow: 'management-review',
    summary: n('Escalate high-potential events to management; the review is independent of the investigation', 'Escalader les événements à haut potentiel ; la revue est indépendante de l\'analyse', 'رویدادهای با شدت بالقوه‌ی زیاد به مدیریت برسد؛ بازبینی مستقل از بررسی باشد'),
    controls: ['hse.hipo-escalation', 'hse.management-review', 'hse.review-not-investigator'], functions: ['IncidentService.step'], tests: ['selftest: case: a fatal-potential near miss at a refinery goes through investigation and management review (scenario D)', 'selftest: case: the investigation leader cannot approve the management review'], evidence: 'hse_incident_history kind status; reviewed_by', owner: 'HSE manager', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-REG-01', standards: [{ id: 'OSHA-1904' }, { id: 'FR-CODE-TRAVAIL' }], module: 'hse-quality', workflow: 'regulatory-reporting',
    summary: n('Record whether an incident must be notified to an authority or a client, the deadline and the evidence of notification; flag overdue notifications', 'Enregistrer l\'obligation de déclaration, l\'échéance et la preuve ; signaler les retards', 'لزوم اعلان به مرجع یا کارفرما، مهلت و شواهد اعلان ثبت و تأخیر نشان داده شود'),
    controls: [], functions: ['@pax/domain regulatoryOverdue', 'IncidentService.saveRegulatory'], tests: ['selftest: case: a reportable incident past its deadline without notification is flagged overdue'], evidence: 'hse_incidents.regulatory; hse_incident_history kind regulatory', owner: 'HSE manager', verification: 'selftest', status: 'partial' },
  { id: 'RQ-OHS-08', standards: [{ id: 'ISO-45001', clause: '10.2' }, { id: 'IOGP-456' }], module: 'hse-quality', workflow: 'investigation',
    summary: n('Investigate in a workspace: terms of reference, team, timeline, evidence with its custody, interviews, causes linked to evidence and validated by a person, barriers, findings, recommendations and an approved report', 'Analyser dans un espace : mandat, équipe, chronologie, preuves et leur traçabilité, entretiens, causes liées aux preuves et validées par une personne, barrières, constats, recommandations et rapport approuvé', 'بررسی در یک فضای کار: شرح وظایف، تیم، گاه‌شمار، شواهد با زنجیره‌ی نگهداری، مصاحبه‌ها، علت‌های پیوسته به شواهد و تأییدشده به دست انسان، موانع، یافته‌ها، توصیه‌ها و گزارش تأییدشده'),
    controls: ['hse.root-cause-validated', 'hse.formal-investigation-team'], functions: ['@pax/domain checkWorkspace, investigationBlocks, causeTree, fishbone, whyChain', 'InvestigationService.save, reportStep'], tests: ['domain: investigation workspace', 'selftest: investigation: a hypothesis root cause does not complete the investigation', 'selftest: investigation: a team member cannot validate a cause', 'selftest: investigation: a confidential interview is hidden from the record viewers'], evidence: 'hse_investigations; documents links (investigation)', owner: 'Investigation leader, HSE officer', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-OHS-09', standards: [{ id: 'ISO-45001', clause: '8.1.2' }, { id: 'ISO-45001', clause: '10.2' }], module: 'hse-quality', workflow: 'corrective-action',
    summary: n('Corrective actions are numbered and carry their type, priority, place in the hierarchy of controls, cause, due dates with justified extensions, evidence and effectiveness criteria', 'Les actions correctives sont numérotées et portent type, priorité, niveau dans la hiérarchie des mesures, cause, échéances et reports justifiés, preuves et critères d\'efficacité', 'اقدام‌های اصلاحی شماره دارند و نوع، اولویت، جایگاه در سلسله‌مراتب کنترل، علت، مهلت با تمدید مستدل، شواهد و معیار اثربخشی را با خود دارند'),
    controls: ['hse.critical-extension-approval', 'hse.action-evidence', 'hse.independent-verification'], functions: ['@pax/domain weakControlsOnly, checkExtension, dueOf', 'HseService.addAction, updateAction, requestExtension, decideExtension, setActionEvidence'], tests: ['domain: corrective actions', 'selftest: capa: actions are numbered', 'selftest: capa: more time on a critical action is approved by another safety officer', 'selftest: capa: a high-priority action is marked done with its evidence (Professional)'], evidence: 'hse_actions (reference, priority, control_level, extensions, evidence_note); documents links (action)', owner: 'Action owner, HSE officer', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-PRIV-01', standards: [{ id: 'GDPR', clause: 'Art. 9' }], module: 'hse-quality', workflow: 'incident',
    summary: n('Restrict injury and health information to those who need it', 'Restreindre les données de blessure et de santé à ceux qui en ont besoin', 'اطلاعات آسیب و سلامت فقط در دسترس کسانی باشد که لازم دارند'),
    controls: ['hse.private-medical-data'], functions: ['HseService.incidentView'], tests: ['selftest: hse: a private case hides the person', 'selftest: hse: a member sees only the incidents he reported', 'selftest: case: medical details of the people affected are not shown to those who only see the records (scenario K)'], evidence: 'hse_incidents.privacy; read-only role excludes hse-quality', owner: 'Data protection officer', verification: 'selftest', status: 'partial' },
  { id: 'RQ-GOV-01', standards: [{ id: 'ISO-45001', clause: '5.3' }], module: 'site', workflow: 'approval',
    summary: n('Segregation of duties: nobody approves his own record', 'Séparation des tâches : personne n\'approuve son propre enregistrement', 'تفکیک وظایف: هیچ‌کس رکورد خودش را تأیید نمی‌کند'),
    controls: ['site.no-self-approval', 'forms.no-self-approval'], functions: ['WorkflowService (allowSelfWhenNoOther: false)'], tests: ['selftest: site: the writer cannot take back the approval of his own report'], evidence: 'wf_actions', owner: 'Company administrator', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-GOV-02', standards: [{ id: 'AACE' }], module: 'site', workflow: 'period-close',
    summary: n('A closed reporting period stays fixed', 'Une période close reste figée', 'دوره‌ی بسته ثابت می‌ماند'),
    controls: ['site.closed-period'], functions: ['SiteService (lock)', 'ScheduleService.closePeriod'], tests: ['selftest: period: no progress at a data date inside the closed period (409)', 'selftest: period: a project member cannot close the period (403)'], evidence: 'pc_period_closes', owner: 'Project controller', verification: 'selftest', status: 'implemented' },
  { id: 'RQ-GOV-03', standards: [{ id: 'PMI-PMBOK' }, { id: 'AACE' }], module: 'project-controls', workflow: 'baseline',
    summary: n('A baseline and a period close are deliberate, authorised and traced', 'Une référence et une clôture sont délibérées, autorisées et tracées', 'مبنا و بستن دوره آگاهانه، مجاز و ردیابی‌شده است'),
    controls: ['project-controls.baseline-step-up'], functions: ['sensitivePermissions in the project-controls manifest'], tests: ['selftest: baseline: a project member cannot set a baseline (403)', 'selftest: period: the planner closes the period through the data date; the schedule reports it'], evidence: 'audit events', owner: 'Project controller', verification: 'selftest', status: 'implemented' },
];

export const standardRef = (id: string) => STANDARDS.find((s) => s.id === id);
