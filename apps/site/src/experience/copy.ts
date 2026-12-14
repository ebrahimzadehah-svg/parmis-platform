/* Copy of the immersive homepage (proof of concept). Every word on screen comes from here, in fa, en and fr. */
import type { Lang } from '../i18n/ui';

export const XP = {
  en: {
    title: 'PAX — Complex Projects. One Platform. (experience preview)',
    nav: ['The film', 'Connected', 'Project control', 'Field to boardroom'],
    navLabel: 'Chapters',
    hero: { h1: 'Complex Projects. One Platform.', sub: 'The connected enterprise platform for engineering, operations and project delivery.', explore: 'Explore PAX', demo: 'Request a demo' },
    connected: {
      kicker: '02 · One connected enterprise', title: ['Your entire organization.', 'Connected.'],
      steps: [
        { h: 'Start with PAX Core', p: 'Your companies, legal entities, units and sites, people and their roles — the structure every module stands on.' },
        { h: 'Add modules one at a time', p: 'Each module works on its own. When you add the next one, they connect: data moves between them instead of spreadsheets.' },
        { h: 'Many companies. One portfolio.', p: 'Several companies and their projects side by side, each with its own data, seen together from the portfolio.' },
      ],
      counter: (m: number, f: number) => `${m} module${m === 1 ? '' : 's'} · ${f} data flow${f === 1 ? '' : 's'}`,
      core: 'PAX Core', coreLine: 'companies · people · roles',
      companies: ['Northgate Energy', 'Delta Fabrication', 'Harbor Utilities'], portfolio: 'Portfolio · Demo Holding',
    },
    controls: {
      kicker: '03 · Enterprise project control', title: ['Control complexity.', 'Deliver with confidence.'],
      lead: 'An EPC schedule of {n} activities and {r} relationships. PAX calculates the critical path, float, baseline variance and forecast — and progress arrives from site for approval.',
      stats: ['activities', 'open on the critical path', 'baseline variance', 'SPI (progress)'],
      step: ['The whole schedule', 'Along the critical path', 'Progress from site, approved', 'Into the S-curve'],
      approved: 'Approved · schedule recalculated',
    },
    field: {
      kicker: '05 · Field operations', title: ['From the field', 'to the boardroom.'],
      lead: 'The daily report on a phone: works, crews, equipment hours and photos. Submitted, it reaches project controls for approval.',
      note: 'Responsive web app in the phone’s browser — no native app yet.',
      submit: 'Submit for approval', submitted: 'In approval',
    },
    end: { title: 'This is the beginning.', p: 'Proof of concept: the remaining chapters (engineering and procurement, HSE and quality, finance, people, library, modules, industries, trust) follow the same system after approval.', explore: 'Explore the modules', demo: 'Request a demo' },
    synthetic: 'Synthetic demonstration data',
  },
  fr: {
    title: 'PAX — Projets complexes. Une seule plateforme. (aperçu de l’expérience)',
    nav: ['Le film', 'Connectée', 'Pilotage de projet', 'Du terrain à la direction'],
    navLabel: 'Chapitres',
    hero: { h1: 'Projets complexes. Une seule plateforme.', sub: 'La plateforme d’entreprise connectée pour l’ingénierie, les opérations et la réalisation des projets.', explore: 'Découvrir PAX', demo: 'Demander une démo' },
    connected: {
      kicker: '02 · Une entreprise connectée', title: ['Toute votre organisation.', 'Connectée.'],
      steps: [
        { h: 'Commencez par PAX Core', p: 'Vos sociétés, entités juridiques, unités et sites, vos collaborateurs et leurs rôles — la structure sur laquelle repose chaque module.' },
        { h: 'Ajoutez les modules un par un', p: 'Chaque module fonctionne seul. Quand vous ajoutez le suivant, ils se connectent : les données circulent entre eux, sans tableurs.' },
        { h: 'Plusieurs sociétés. Un portefeuille.', p: 'Plusieurs sociétés et leurs projets côte à côte, chacune avec ses données, vues ensemble depuis le portefeuille.' },
      ],
      counter: (m: number, f: number) => `${m} module${m > 1 ? 's' : ''} · ${f} flux de données`,
      core: 'PAX Core', coreLine: 'sociétés · personnes · rôles',
      companies: ['Northgate Energy', 'Delta Fabrication', 'Harbor Utilities'], portfolio: 'Portefeuille · Demo Holding',
    },
    controls: {
      kicker: '03 · Pilotage de projet', title: ['Maîtrisez la complexité.', 'Livrez en confiance.'],
      lead: 'Un planning EPC de {n} activités et {r} liens. PAX calcule le chemin critique, les marges, l’écart à la référence et la prévision — et l’avancement arrive du chantier pour approbation.',
      stats: ['activités', 'ouvertes sur le chemin critique', 'écart à la référence', 'SPI (avancement)'],
      step: ['Tout le planning', 'Le long du chemin critique', 'Avancement du chantier, approuvé', 'Dans la courbe en S'],
      approved: 'Approuvé · planning recalculé',
    },
    field: {
      kicker: '05 · Opérations terrain', title: ['Du terrain', 'à la direction.'],
      lead: 'Le rapport journalier sur téléphone : travaux, équipes, heures d’engins et photos. Envoyé, il arrive au pilotage de projet pour approbation.',
      note: 'Application web adaptée au navigateur du téléphone — pas encore d’application native.',
      submit: 'Envoyer pour approbation', submitted: 'En approbation',
    },
    end: { title: 'Ce n’est qu’un début.', p: 'Preuve de concept : les autres chapitres (ingénierie et achats, HSE et qualité, finance, ressources humaines, bibliothèque, modules, industries, confiance) suivront le même système après validation.', explore: 'Découvrir les modules', demo: 'Demander une démo' },
    synthetic: 'Données de démonstration fictives',
  },
  fa: {
    title: 'PAX — پروژه‌های پیچیده. یک پلتفرم. (پیش‌نمایش تجربه)',
    nav: ['فیلم', 'یکپارچه', 'کنترل پروژه', 'از کارگاه تا مدیریت'],
    navLabel: 'فصل‌ها',
    hero: { h1: 'پروژه‌های پیچیده. یک پلتفرم.', sub: 'پلتفرم یکپارچه‌ی سازمانی برای مهندسی، عملیات و اجرای پروژه.', explore: 'آشنایی با PAX', demo: 'درخواست دمو' },
    connected: {
      kicker: '۰۲ · سازمانی یکپارچه', title: ['کل سازمان شما.', 'به هم پیوسته.'],
      steps: [
        { h: 'با هسته‌ی PAX شروع کنید', p: 'شرکت‌ها، اشخاص حقوقی، واحدها و سایت‌ها، کارکنان و نقش‌هایشان — ساختاری که هر ماژول روی آن می‌ایستد.' },
        { h: 'ماژول‌ها را یکی‌یکی اضافه کنید', p: 'هر ماژول به‌تنهایی کار می‌کند. با افزودن ماژول بعدی، به هم وصل می‌شوند: داده به‌جای فایل اکسل میان آن‌ها جریان می‌یابد.' },
        { h: 'چند شرکت. یک سبد.', p: 'چند شرکت و پروژه‌هایشان کنار هم، هر کدام با داده‌ی خودش، و همه با هم از نگاه سبد پروژه‌ها.' },
      ],
      counter: (m: number, f: number) => `${m.toLocaleString('fa-IR')} ماژول · ${f.toLocaleString('fa-IR')} جریان داده`,
      core: 'PAX Core', coreLine: 'شرکت‌ها · کارکنان · نقش‌ها',
      companies: ['Northgate Energy', 'Delta Fabrication', 'Harbor Utilities'], portfolio: 'سبد · Demo Holding',
    },
    controls: {
      kicker: '۰۳ · کنترل پروژه', title: ['پیچیدگی را مهار کنید.', 'با اطمینان تحویل دهید.'],
      lead: 'برنامه‌ی یک پروژه‌ی EPC با {n} فعالیت و {r} ارتباط. PAX مسیر بحرانی، شناوری، انحراف از خط مبنا و پیش‌بینی را محاسبه می‌کند — و پیشرفت از کارگاه برای تأیید می‌رسد.',
      stats: ['فعالیت', 'باز روی مسیر بحرانی', 'انحراف از خط مبنا', 'SPI (پیشرفت)'],
      step: ['کل برنامه', 'در امتداد مسیر بحرانی', 'پیشرفت کارگاه، تأییدشده', 'به منحنی S'],
      approved: 'تأیید شد · برنامه دوباره محاسبه شد',
    },
    field: {
      kicker: '۰۵ · عملیات کارگاهی', title: ['از کارگاه', 'تا اتاق مدیریت.'],
      lead: 'گزارش روزانه روی گوشی: کارها، گروه‌ها، ساعت ماشین‌آلات و عکس‌ها. پس از ارسال، برای تأیید به کنترل پروژه می‌رسد.',
      note: 'برنامه‌ی وب واکنش‌گرا در مرورگر گوشی — هنوز اپلیکیشن بومی ندارد.',
      submit: 'ارسال برای تأیید', submitted: 'در گردش تأیید',
    },
    end: { title: 'این تازه آغاز است.', p: 'نمونه‌ی اولیه: فصل‌های دیگر (مهندسی و خرید، ایمنی و کیفیت، مالی، منابع انسانی، کتابخانه، ماژول‌ها، صنایع، اعتماد) پس از تأیید با همین سامانه ساخته می‌شوند.', explore: 'آشنایی با ماژول‌ها', demo: 'درخواست دمو' },
    synthetic: 'داده‌ی نمایشی ساختگی',
  },
} as const;

export type XpCopy = (typeof XP)['en'];
export const xp = (lang: Lang) => XP[lang] as unknown as XpCopy;
