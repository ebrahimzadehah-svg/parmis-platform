/* Synthetic HAZOP study for the CONCEPT screen (specialist module, not built). Unit, nodes, tags, causes and
   recommendations are invented for the sample HDPE project (PC-0907); they describe no real plant or company. */
import { tri, type Tri } from '../lib/i18n';

export type Guide = 'no' | 'more' | 'less' | 'reverse' | 'aswell' | 'partof' | 'otherthan' | 'early' | 'late';
export const GUIDEWORDS: { id: Guide; label: Tri; hint: Tri }[] = [
  { id: 'no', label: tri('هیچ', 'No', 'Pas de'), hint: tri('نفی کامل هدف طراحی', 'Complete negation of the design intent', 'Négation complète de l’intention') },
  { id: 'more', label: tri('بیشتر', 'More', 'Plus'), hint: tri('افزایش کمّی', 'Quantitative increase', 'Augmentation quantitative') },
  { id: 'less', label: tri('کمتر', 'Less', 'Moins'), hint: tri('کاهش کمّی', 'Quantitative decrease', 'Diminution quantitative') },
  { id: 'reverse', label: tri('معکوس', 'Reverse', 'Inverse'), hint: tri('جهت مخالف هدف', 'Logical opposite of the intent', 'Opposé logique de l’intention') },
  { id: 'aswell', label: tri('همچنین', 'As well as', 'En plus de'), hint: tri('افزوده بر هدف (ناخالصی)', 'Qualitative addition (contamination)', 'Ajout qualitatif (contamination)') },
  { id: 'partof', label: tri('بخشی از', 'Part of', 'Partie de'), hint: tri('کاهش کیفی', 'Qualitative decrease', 'Diminution qualitative') },
  { id: 'otherthan', label: tri('غیر از', 'Other than', 'Autre que'), hint: tri('جایگزینی کامل', 'Complete substitution', 'Substitution complète') },
  { id: 'early', label: tri('زودتر', 'Early', 'Tôt'), hint: tri('نسبت به زمان یا ترتیب', 'Relative to clock time or sequence', 'Par rapport au temps ou à la séquence') },
  { id: 'late', label: tri('دیرتر', 'Late', 'Tard'), hint: tri('نسبت به زمان یا ترتیب', 'Relative to clock time or sequence', 'Par rapport au temps ou à la séquence') },
];
export const guide = (g: Guide) => GUIDEWORDS.find((x) => x.id === g)!;

export type Param = 'flow' | 'pressure' | 'temperature' | 'level' | 'composition' | 'sequence';
export const PARAMS: Record<Param, Tri> = {
  flow: tri('جریان', 'Flow', 'Débit'), pressure: tri('فشار', 'Pressure', 'Pression'), temperature: tri('دما', 'Temperature', 'Température'),
  level: tri('سطح', 'Level', 'Niveau'), composition: tri('ترکیب', 'Composition', 'Composition'), sequence: tri('توالی', 'Sequence', 'Séquence'),
};

export interface HzNode { id: string; no: string; title: Tri; intent: Tri; pid: string; tag: string; design: string }
export const NODES: HzNode[] = [
  { id: 'n1', no: 'N1', title: tri('خط اتیلن از مرز واحد تا درام D-201', 'Ethylene header from battery limit to feed drum D-201', 'Collecteur éthylène de la limite de batterie au ballon D-201'),
    intent: tri('رساندن اتیلن گرید پلیمر با فشار ۲۸ بار، دمای ۳۰ درجه و حداکثر ۲۲ تن در ساعت', 'Deliver polymer-grade ethylene at 28 barg, 30 °C, up to 22 t/h', 'Fournir de l’éthylène qualité polymère à 28 barg, 30 °C, jusqu’à 22 t/h'),
    pid: '200-PID-1101', tag: 'D-201', design: '35 barg / 80 °C' },
  { id: 'n2', no: 'N2', title: tri('تزریق کومونومر: مخزن T-203 تا پمپ‌های P-203A/B', 'Comonomer dosing: tank T-203 to dosing pumps P-203A/B', 'Dosage comonomère : réservoir T-203 vers pompes P-203A/B'),
    intent: tri('تزریق ۱-بوتن به میزان ۰٫۶ تا ۱٫۲ تن در ساعت به نسبت جریان اتیلن', 'Dose 1-butene at 0.6–1.2 t/h, ratio-controlled to ethylene', 'Doser le 1-butène à 0,6–1,2 t/h, en ratio avec l’éthylène'),
    pid: '200-PID-1102', tag: 'P-203A/B', design: '40 barg / 60 °C' },
  { id: 'n3', no: 'N3', title: tri('بسترهای خالص‌سازی V-205A/B (حذف رطوبت و اکسیژن)', 'Feed purification beds V-205A/B (moisture and oxygen removal)', 'Lits de purification V-205A/B (eau et oxygène)'),
    intent: tri('کاهش آب و اکسیژن به کمتر از ۱ ppm پیش از راکتور', 'Reduce water and O₂ below 1 ppm before the reactor', 'Réduire eau et O₂ sous 1 ppm avant le réacteur'),
    pid: '200-PID-1103', tag: 'V-205A/B', design: '35 barg / 250 °C (regen)' },
  { id: 'n4', no: 'N4', title: tri('خط خوراک راکتور R-210 شامل FCV-2105 و شیر یک‌طرفه', 'Reactor feed line to R-210 incl. FCV-2105 and check valve', 'Ligne d’alimentation R-210 avec FCV-2105 et clapet'),
    intent: tri('رساندن جریان ترکیبی به راکتور با فشار ۲۶ بار و دمای ۴۰ درجه', 'Feed the combined stream to R-210 at 26 barg, 40 °C', 'Alimenter R-210 en flux combiné à 26 barg, 40 °C'),
    pid: '200-PID-1104', tag: 'FCV-2105', design: '35 barg / 80 °C' },
];

export interface CauseDef { id: string; text: Tri }
export const CAUSES: CauseDef[] = [
  { id: 'c1', text: tri('شیر کنترل جریان در حالت بسته از کار می‌افتد', 'Flow control valve fails closed', 'La vanne de régulation se bloque fermée') },
  { id: 'c2', text: tri('شیر کنترل جریان در حالت باز از کار می‌افتد', 'Flow control valve fails open', 'La vanne de régulation se bloque ouverte') },
  { id: 'c3', text: tri('قطع تأمین از مرز واحد', 'Loss of supply at battery limit', 'Perte d’alimentation en limite de batterie') },
  { id: 'c4', text: tri('توقف پمپ یا قطع برق', 'Pump trip or power failure', 'Déclenchement pompe ou perte d’alimentation électrique') },
  { id: 'c5', text: tri('بسته ماندن اشتباهی شیر دستی خروجی', 'Manual outlet valve closed in error', 'Vanne manuelle de sortie fermée par erreur') },
  { id: 'c6', text: tri('فشار راکتور بیشتر از خوراک و نشتی شیر یک‌طرفه', 'Reactor pressure above feed pressure and check valve passing', 'Pression réacteur supérieure et clapet non étanche') },
  { id: 'c7', text: tri('کنترل‌کننده‌ی فشار PIC-2103 سیگنال بالا می‌دهد', 'Pressure controller PIC-2103 fails high', 'Le régulateur PIC-2103 défaille en haut') },
  { id: 'c8', text: tri('اشباع بستر خالص‌سازی و عبور ناخالصی', 'Purification bed exhausted, impurity breakthrough', 'Lit de purification saturé, percée d’impuretés') },
  { id: 'c9', text: tri('تحویل مادّه‌ی اشتباه به مخزن', 'Wrong material delivered to the tank', 'Mauvais produit livré au réservoir') },
  { id: 'c10', text: tri('قطع آب خنک‌کننده یا خطای کنترل دما', 'Loss of cooling water or temperature control fault', 'Perte d’eau de refroidissement ou défaut de régulation') },
  { id: 'c11', text: tri('خطای اپراتور در توالی احیای بستر', 'Operator error in the bed regeneration sequence', 'Erreur opérateur dans la séquence de régénération') },
  { id: 'c12', text: tri('خرابی کنترل‌کننده‌ی سطح LIC-2031', 'Level controller LIC-2031 fails', 'Défaillance du régulateur de niveau LIC-2031') },
  { id: 'c13', text: tri('آتش خارجی در محدوده‌ی درام', 'External fire around the drum', 'Feu externe autour du ballon') },
  { id: 'c14', text: tri('خطای کنترل‌کننده‌ی نسبت FFIC-2032', 'Ratio controller FFIC-2032 fault', 'Défaut du régulateur de ratio FFIC-2032') },
];
export const cause = (id: string) => CAUSES.find((c) => c.id === id)!;

export interface SafeguardDef { id: string; text: Tri; tag: string; ipl: boolean }
export const SAFEGUARDS: SafeguardDef[] = [
  { id: 'sg1', text: tri('هشدار جریان کم با پاسخ اپراتور', 'Low-flow alarm with operator response', 'Alarme débit bas avec réponse opérateur'), tag: 'FAL-2101', ipl: false },
  { id: 'sg2', text: tri('تریپ کمبود خوراک راکتور (SIL 2)', 'Reactor low-feed trip (SIL 2)', 'Déclenchement manque d’alimentation (SIL 2)'), tag: 'SIF-210-03', ipl: true },
  { id: 'sg3', text: tri('شیر اطمینان برای حالت انسداد خروجی', 'Relief valve sized for blocked outlet', 'Soupape dimensionnée pour sortie bloquée'), tag: 'PSV-2102', ipl: true },
  { id: 'sg4', text: tri('شیر یک‌طرفه و تریپ جریان معکوس', 'Check valve and reverse-flow trip', 'Clapet et déclenchement débit inverse'), tag: 'XV-2107', ipl: true },
  { id: 'sg5', text: tri('هشدار فشار بالا', 'High-pressure alarm', 'Alarme pression haute'), tag: 'PAH-2103', ipl: false },
  { id: 'sg6', text: tri('آنالایزر رطوبت با هشدار بالا', 'Moisture analyser with high alarm', 'Analyseur d’humidité avec alarme haute'), tag: 'AI-2105', ipl: false },
  { id: 'sg7', text: tri('پمپ رزرو با راه‌اندازی خودکار', 'Standby pump with auto-start', 'Pompe de secours à démarrage auto'), tag: 'P-203B', ipl: false },
  { id: 'sg8', text: tri('دستورالعمل احیای بستر', 'Bed regeneration procedure', 'Procédure de régénération'), tag: 'OP-200-04', ipl: false },
  { id: 'sg9', text: tri('کنترل گواهی مواد هنگام دریافت (آزمایشگاه)', 'Material certificate check on receipt (lab)', 'Contrôle du certificat à réception (labo)'), tag: 'QC-12', ipl: false },
  { id: 'sg10', text: tri('تریپ سطح خیلی بالا و بستن ورودی (SIL 1)', 'High-high level trip closing inlet (SIL 1)', 'Déclenchement niveau très haut fermant l’entrée (SIL 1)'), tag: 'LZHH-2031', ipl: true },
  { id: 'sg11', text: tri('آشکارسازی آتش و گاز با سامانه‌ی پاشش', 'Fire and gas detection with deluge', 'Détection feu et gaz avec déluge'), tag: 'F&G-200', ipl: false },
  { id: 'sg12', text: tri('هشدار نسبت بالا و محدودکننده‌ی نسبت در DCS', 'High-ratio alarm and ratio clamp in DCS', 'Alarme ratio haut et limitation dans le SNCC'), tag: 'FFAH-2032', ipl: false },
  { id: 'sg13', text: tri('تریپ دمای خیلی بالا (SIL 1)', 'High-high temperature trip (SIL 1)', 'Déclenchement température très haute (SIL 1)'), tag: 'TZHH-2104', ipl: true },
];
export const safeguard = (id: string) => SAFEGUARDS.find((s) => s.id === id)!;

export type RecStatus = 'open' | 'progress' | 'done' | 'rejected';
export interface RecDef { id: string; no: string; text: Tri; owner: string; due: string; status: RecStatus }
export const RECS: RecDef[] = [
  { id: 'r1', no: 'R-01', text: tri('اندازه‌ی PSV-2102 برای حالت جریان معکوس از R-210 بررسی شود', 'Verify PSV-2102 sizing for the reverse-flow case from R-210', 'Vérifier le dimensionnement de PSV-2102 pour le retour depuis R-210'), owner: 'u8', due: '2026-12-15', status: 'progress' },
  { id: 'r2', no: 'R-02', text: tri('تریپ مستقل جریان کم روی خوراک کومونومر (ترانسمیتر جدا) افزوده شود', 'Add an independent low-flow trip on comonomer feed (separate transmitter)', 'Ajouter un déclenchement débit bas indépendant sur le comonomère'), owner: 'u4', due: '2027-01-20', status: 'open' },
  { id: 'r3', no: 'R-03', text: tri('در OP-200-04 تأیید نفر دوم برای توالی بستر الزامی شود', 'Require second-operator verification of the bed sequence in OP-200-04', 'Exiger une double vérification de la séquence dans OP-200-04'), owner: 'u10', due: '2026-12-05', status: 'done' },
  { id: 'r4', no: 'R-04', text: tri('آنالایزر آنلاین اکسیژن پس از V-205 با اینترلاک خوراک راکتور نصب شود', 'Install an online O₂ analyser after V-205 with a reactor feed interlock', 'Installer un analyseur O₂ en ligne après V-205 avec verrouillage'), owner: 'u8', due: '2027-02-10', status: 'open' },
  { id: 'r5', no: 'R-05', text: tri('SIL تریپ جریان معکوس XV-2107 در LOPA تأیید شود', 'Confirm the SIL of reverse-flow trip XV-2107 in LOPA', 'Confirmer le SIL du déclenchement XV-2107 en LOPA'), owner: 'u7', due: '2026-11-20', status: 'progress' },
  { id: 'r6', no: 'R-06', text: tri('اتصال تخلیه‌ی اختصاصی برای ۱-بوتن پیش‌بینی شود', 'Provide a dedicated unloading coupling for 1-butene', 'Prévoir un raccord de dépotage dédié au 1-butène'), owner: 'u6', due: '2026-12-20', status: 'open' },
  { id: 'r7', no: 'R-07', text: tri('هشدار دمای بالا پس از خنک‌کن E-201 افزوده شود', 'Add a high-temperature alarm downstream of cooler E-201', 'Ajouter une alarme température haute après E-201'), owner: 'u4', due: '2026-12-30', status: 'rejected' },
  { id: 'r8', no: 'R-08', text: tri('بار آتش شیر اطمینان D-201 طبق API 521 بازبینی شود', 'Review the fire-case relief load of D-201 per API 521', 'Revoir la charge de décharge feu de D-201 selon API 521'), owner: 'u8', due: '2027-01-15', status: 'open' },
];

export interface HzRow { id: string; node: string; param: Param; guide: Guide; cause: string; consequence: Tri; S: number; L: number; safeguards: string[]; recs: string[] }
const R = (id: string, node: string, param: Param, g: Guide, c: string, consequence: Tri, S: number, L: number, safeguards: string[], recs: string[] = []): HzRow => ({ id, node, param, guide: g, cause: c, consequence, S, L, safeguards, recs });
export const ROWS: HzRow[] = [
  R('h1', 'n1', 'flow', 'no', 'c1', tri('قطع خوراک اتیلن؛ نوسان دمای راکتور و محصول خارج از مشخصات', 'Loss of ethylene feed; reactor temperature excursion and off-spec polymer', 'Perte d’éthylène ; écart de température réacteur, polymère hors spécification'), 3, 3, ['sg1', 'sg2']),
  R('h2', 'n1', 'flow', 'no', 'c3', tri('توقف خوراک، اختلال راکتور و فلرینگ هنگام راه‌اندازی دوباره', 'Feed loss, reactor upset and flaring on restart', 'Perte d’alimentation, perturbation et torchage au redémarrage'), 2, 3, ['sg1']),
  R('h3', 'n1', 'flow', 'more', 'c2', tri('دبی زیاد اتیلن؛ افزایش فشار راکتور و خطر واکنش فرار', 'High ethylene rate; reactor pressure rise, runaway risk', 'Débit élevé ; montée en pression, risque d’emballement'), 4, 3, ['sg5', 'sg3'], ['r1']),
  R('h4', 'n1', 'pressure', 'more', 'c5', tri('فشار D-201 از طراحی (۳۵ بار) بالاتر می‌رود؛ نشت گاز قابل اشتعال', 'D-201 overpressure above 35 barg design; loss of containment of flammable gas', 'Surpression de D-201 au-delà de 35 barg ; perte de confinement'), 5, 2, ['sg3', 'sg5'], ['r1']),
  R('h5', 'n1', 'pressure', 'more', 'c13', tri('درام در معرض آتش؛ فشار بیش از حد و احتمال BLEVE', 'Fire exposure of D-201; overpressure and BLEVE potential', 'Exposition au feu de D-201 ; surpression et risque de BLEVE'), 5, 1, ['sg3', 'sg11'], ['r8']),
  R('h6', 'n1', 'temperature', 'more', 'c10', tri('دمای بالاتر خوراک؛ کاهش حاشیه‌ی خنک‌کاری راکتور', 'Higher feed temperature; reduced reactor cooling margin', 'Alimentation plus chaude ; marge de refroidissement réduite'), 3, 2, ['sg13'], ['r7']),
  R('h7', 'n1', 'level', 'more', 'c12', tri('انتقال مایع میعانی به خوراک راکتور؛ اختلال راکتور', 'Liquid carry-over into reactor feed; reactor upset', 'Entraînement de liquide vers le réacteur ; perturbation'), 3, 3, ['sg10']),
  R('h8', 'n2', 'flow', 'no', 'c4', tri('بدون کومونومر؛ چگالی محصول خارج از مشخصات', 'No comonomer; product density off-spec', 'Pas de comonomère ; densité hors spécification'), 2, 4, ['sg7'], ['r2']),
  R('h9', 'n2', 'flow', 'more', 'c14', tri('کومونومر زیاد؛ محصول کم‌چگال، رسوب و ورقه‌شدن در راکتور', 'Excess comonomer; low-density product, reactor fouling and sheeting', 'Excès de comonomère ; encrassement et feuilletage'), 3, 3, ['sg12'], ['r2']),
  R('h10', 'n2', 'flow', 'reverse', 'c6', tri('برگشت اتیلن به مخزن T-203؛ فشار بیش از حد مخزن', 'Ethylene back-flow into tank T-203; tank overpressure', 'Retour d’éthylène vers T-203 ; surpression du réservoir'), 4, 3, ['sg4', 'sg3'], ['r5']),
  R('h11', 'n2', 'composition', 'otherthan', 'c9', tri('تزریق مادّه‌ی اشتباه؛ مسمومیت کاتالیست و توقف راکتور', 'Wrong material dosed; catalyst poisoning and reactor shutdown', 'Mauvais produit dosé ; empoisonnement du catalyseur'), 3, 2, ['sg9'], ['r6']),
  R('h12', 'n2', 'pressure', 'less', 'c4', tri('کاویتاسیون پمپ و آسیب آب‌بند؛ نشت بوتن', 'Pump cavitation and seal damage; butene leak at the seal', 'Cavitation et garniture endommagée ; fuite de butène'), 3, 2, ['sg7']),
  R('h13', 'n3', 'composition', 'aswell', 'c8', tri('عبور رطوبت یا اکسیژن به راکتور؛ غیرفعال شدن کاتالیست و خطر واکنش فرار هنگام بازیابی', 'Moisture/O₂ breakthrough; catalyst deactivation, runaway potential on recovery', 'Percée d’eau/O₂ ; désactivation, risque d’emballement à la reprise'), 4, 3, ['sg6'], ['r4']),
  R('h14', 'n3', 'sequence', 'early', 'c11', tri('بستر پیش از خنک شدن در مدار قرار می‌گیرد؛ گاز داغ احیا به راکتور می‌رسد', 'Bed put on line before cool-down; hot regeneration gas reaches the reactor', 'Lit remis en service avant refroidissement ; gaz chaud vers le réacteur'), 4, 2, ['sg8', 'sg13'], ['r3']),
  R('h15', 'n3', 'sequence', 'late', 'c11', tri('بستر اشباع‌شده در مدار می‌ماند؛ عبور ناخالصی', 'Exhausted bed left on line; impurity slip', 'Lit saturé laissé en service ; fuite d’impuretés'), 3, 3, ['sg6', 'sg8'], ['r3', 'r4']),
  R('h16', 'n3', 'temperature', 'more', 'c10', tri('دمای زیاد بستر هنگام احیا؛ آسیب جاذب', 'Bed over-temperature during regeneration; adsorbent damage', 'Surchauffe du lit en régénération ; adsorbant endommagé'), 2, 2, ['sg13']),
  R('h17', 'n3', 'composition', 'partof', 'c8', tri('حذف ناقص ناخالصی؛ انحراف کیفیت محصول', 'Only partial removal; product quality drift', 'Élimination partielle ; dérive de qualité'), 2, 3, ['sg6'], ['r4']),
  R('h18', 'n4', 'flow', 'no', 'c1', tri('قطع خوراک ترکیبی R-210؛ تریپ راکتور', 'Loss of combined feed to R-210; reactor trip', 'Perte d’alimentation de R-210 ; déclenchement'), 3, 3, ['sg1', 'sg2']),
  R('h19', 'n4', 'flow', 'reverse', 'c6', tri('برگشت دوغاب راکتور به خط خوراک؛ گرفتگی و فشار بیش از حد بالادست', 'Reactor slurry back-flow into the feed line; plugging and upstream overpressure', 'Retour de suspension vers la ligne ; bouchage et surpression amont'), 4, 3, ['sg4'], ['r5', 'r1']),
  R('h20', 'n4', 'pressure', 'more', 'c7', tri('فشار بیش از حد خط خوراک؛ نشت فلنج گاز قابل اشتعال', 'Feed line overpressure; flange leak of flammable gas', 'Surpression de ligne ; fuite à une bride'), 4, 2, ['sg3', 'sg5']),
  R('h21', 'n4', 'flow', 'less', 'c1', tri('خوراک کمتر؛ تولید کمتر و نسبت بالای کاتالیست به خوراک', 'Reduced feed; lower output and high catalyst-to-feed ratio', 'Alimentation réduite ; production plus faible'), 2, 3, ['sg1']),
  R('h22', 'n4', 'composition', 'aswell', 'c8', tri('رسیدن ناخالصی به راکتور؛ غیرفعال شدن کاتالیست', 'Impurities reach the reactor; catalyst deactivation', 'Impuretés au réacteur ; désactivation du catalyseur'), 3, 2, ['sg6'], ['r4']),
];

/* risk = severity × likelihood on the sample company 5×5 matrix; each IPL lowers likelihood by one step */
export type RiskCat = 'low' | 'medium' | 'high' | 'veryhigh';
export const riskCat = (S: number, L: number): RiskCat => { const x = S * L; return x >= 15 ? 'veryhigh' : x >= 10 ? 'high' : x >= 5 ? 'medium' : 'low'; };
export const mitigatedL = (r: HzRow) => Math.max(1, r.L - r.safeguards.filter((s) => safeguard(s).ipl).length);
export const RISK_LABEL: Record<RiskCat, { short: Tri; label: Tri }> = {
  low: { short: tri('ک', 'L', 'F'), label: tri('کم', 'Low', 'Faible') },
  medium: { short: tri('م', 'M', 'M'), label: tri('متوسط', 'Medium', 'Moyen') },
  high: { short: tri('ز', 'H', 'É'), label: tri('زیاد', 'High', 'Élevé') },
  veryhigh: { short: tri('خز', 'VH', 'TÉ'), label: tri('خیلی زیاد', 'Very high', 'Très élevé') },
};
export const RISK_BG: Record<RiskCat, string> = {
  low: 'var(--success-soft)',
  medium: 'var(--warning-soft)',
  high: 'color-mix(in oklab, var(--warning) 38%, var(--surface))',
  veryhigh: 'color-mix(in oklab, var(--danger) 40%, var(--surface))',
};

export const STUDY = {
  title: tri('واحد ۲۰۰ — خوراک راکتور HDPE', 'Unit 200 — HDPE reactor feed', 'Unité 200 — alimentation réacteur PEHD'),
  ref: 'HAZ-PC0907-200', revision: 'Rev B', date: '2026-11-18', session: 3, sessions: 4, method: 'IEC 61882',
  team: [
    { id: 'u7', role: tri('رئیس جلسه', 'Chair', 'Président') },
    { id: 'u3', role: tri('دبیر', 'Scribe', 'Secrétaire') },
    { id: 'u8', role: tri('فرایند', 'Process', 'Procédés') },
    { id: 'u4', role: tri('ابزار دقیق', 'Instrument', 'Instrumentation') },
    { id: 'u10', role: tri('بهره‌برداری', 'Operations', 'Exploitation') },
  ],
};
