/* Content of the generic website pages (SITEMAP §2). Draft copy; final content in Phase 8.
   Statements describe the approved design (Phase 1 documents), never unbuilt features as available. */
type T = { fa: string; en: string; fr?: string };
export interface Section { title: T; body: T }
export interface PageInfo {
  slug: string;
  title: T;
  lead: T;
  sections: Section[];
  form?: 'demo' | 'trial' | 'contact';
  plans?: boolean;
}

const s = (tfa: string, ten: string, bfa: string, ben: string): Section => ({ title: { fa: tfa, en: ten }, body: { fa: bfa, en: ben } });

export const PAGES: PageInfo[] = [
  {
    slug: 'platform', title: { fa: 'پلتفرم', en: 'Platform', fr: 'Plateforme' },
    lead: { fa: 'یک هسته‌ی مشترک برای همه‌ی ماژول‌ها: شرکت، پروژه، کاربران، دسترسی، گردش کار و امنیت.', en: 'One shared core for every module: company, projects, users, access, workflow and security.' },
    sections: [
      s('Company Core رایگان', 'Company Core, included', 'ساختار شرکت، واحدها، کارکنان پایه، رجیستر پروژه‌ها و طرف‌های تجاری؛ همیشه همراه هر اشتراک.', 'Company structure, units, basic people records, project registry and business partners; included with every subscription.'),
      s('گردش کار و سقف اختیار', 'Workflow and approval authority', 'مسیر تأیید قابل تنظیم برای هر نوع سند، با جانشینی، مهلت و سقف اختیار جدا از دسترسی.', 'Configurable approval routes for every document type, with delegation, deadlines and approval limits separate from permissions.'),
      s('دسترسی دقیق', 'Precise access control', 'نقش در محدوده‌ی شرکت، واحد یا پروژه؛ داده‌ی حساس فقط با مجوز صریح.', 'Roles scoped to company, unit or project; sensitive data only with explicit permission.'),
      s('جداسازی کامل شرکت‌ها', 'Complete tenant isolation', 'داده‌ی هر شرکت در سه لایه‌ی مستقل جدا می‌ماند: نشست، دسترسی به داده و خود پایگاه داده.', 'Each company’s data is separated in three independent layers: session, data access and the database itself.'),
    ],
  },
  {
    slug: 'solutions', title: { fa: 'راه‌حل‌ها', en: 'Solutions', fr: 'Solutions' },
    lead: { fa: 'از یک ماژول برای یک تیم تا مجموعه‌ی کامل برای کل شرکت.', en: 'From one module for one team to the full suite for the whole company.' },
    sections: [
      s('شرکت‌های کوچک', 'Small companies', 'با یک یا دو ماژول شروع کنید؛ گردش تأیید ساده‌ی یک‌مرحله‌ای.', 'Start with one or two modules and a simple one-step approval.'),
      s('شرکت‌های متوسط', 'Mid-size companies', 'چند پروژه‌ی هم‌زمان، چند نهاد حقوقی و ماژول‌های متصل.', 'Several concurrent projects, several legal entities and connected modules.'),
      s('سازمان‌های بزرگ', 'Enterprises', 'مجموعه‌ی کامل، پایگاه داده‌ی اختصاصی در صورت نیاز، ورود یکپارچه (SSO) و گزارش‌گیری سازمانی.', 'Full suite, dedicated database when required, single sign-on and enterprise reporting.'),
    ],
  },
  {
    slug: 'industries', title: { fa: 'صنایع', en: 'Industries', fr: 'Secteurs' },
    lead: { fa: 'ساخته‌شده از تجربه‌ی واقعی پروژه‌های ساخت.', en: 'Built from real construction project experience.' },
    sections: [
      s('ساختمان', 'Buildings', 'پروژه‌های مسکونی، اداری و تجاری.', 'Residential, office and commercial projects.'),
      s('زیرساخت', 'Infrastructure', 'راه، پل، تونل و شبکه‌ها.', 'Roads, bridges, tunnels and networks.'),
      s('انرژی', 'Energy', 'نیروگاه‌ها و خطوط انتقال.', 'Power plants and transmission lines.'),
      s('صنعتی و EPC', 'Industrial & EPC', 'طرح‌های مهندسی، تأمین و ساخت.', 'Engineering, procurement and construction projects.'),
    ],
  },
  {
    slug: 'integrations', title: { fa: 'یکپارچگی', en: 'Integrations', fr: 'Intégrations' },
    lead: { fa: 'ماژول‌ها به هم وصل‌اند؛ هر ماژول تنها هم کار می‌کند.', en: 'Modules connect to each other; each module also works on its own.' },
    sections: [
      s('بین ماژول‌ها', 'Between modules', 'گزارش روزانه‌ی تأییدشده پیشرفت، حضور و مقادیر را به ماژول‌های دیگر می‌دهد؛ صورت‌وضعیت تأییدشده سند مالی می‌سازد.', 'An approved daily report feeds progress, attendance and quantities; an approved statement creates the accounting entry.'),
      s('API بیرونی', 'External API', 'API و Webhook امضاشده برای سیستم‌های دیگر (برنامه‌ریزی‌شده برای Phase 7).', 'API and signed webhooks for other systems (planned for Phase 7).'),
    ],
  },
  {
    slug: 'pricing', title: { fa: 'قیمت', en: 'Pricing', fr: 'Tarifs' }, plans: true,
    lead: { fa: 'ماژول‌ها را جدا یا به‌صورت مجموعه‌ی کامل بخرید. قیمت‌ها هنگام عرضه اعلام می‌شود.', en: 'Buy modules individually or as the full suite. Prices will be announced at launch.' },
    sections: [],
  },
  {
    slug: 'demo', title: { fa: 'دمو', en: 'Demo', fr: 'Démo' }, form: 'demo',
    lead: { fa: 'دموی تعاملی روی همان نرم‌افزار واقعی با داده‌ی ساختگی، یا جلسه‌ی دمو با ما.', en: 'An interactive demo on the real product with synthetic data, or a guided session with us.' },
    sections: [],
  },
  {
    slug: 'trial', title: { fa: 'آزمایش رایگان', en: 'Free trial', fr: 'Essai gratuit' }, form: 'trial',
    lead: { fa: '۳۰ روز، همه‌ی ماژول‌ها. درخواست شما بررسی و فعال می‌شود.', en: '30 days, every module. Your request is reviewed and activated.' },
    sections: [],
  },
  {
    slug: 'about', title: { fa: 'درباره‌ی ما', en: 'About', fr: 'À propos' },
    lead: { fa: 'PAX از سال‌ها کار واقعی در مدیریت پروژه‌های ساخت آمده است.', en: 'PAX grew out of years of real construction project management.' },
    sections: [s('ماموریت', 'Mission', 'از راهبرد تا اجرا: یک پلتفرم برای کل چرخه‌ی کار شرکت.', 'From strategy to execution: one platform for the whole operating cycle of a company.')],
  },
  {
    slug: 'contact', title: { fa: 'تماس', en: 'Contact', fr: 'Contact' }, form: 'contact',
    lead: { fa: 'سؤالی دارید؟ پیام بگذارید.', en: 'Questions? Leave us a message.' }, sections: [],
  },
  {
    slug: 'help', title: { fa: 'مرکز راهنما', en: 'Help Center', fr: 'Centre d’aide' },
    lead: { fa: 'راهنمای گام‌به‌گام هر ماژول همراه عرضه منتشر می‌شود.', en: 'Step-by-step guides for each module are published at launch.' }, sections: [],
  },
  {
    slug: 'docs', title: { fa: 'مستندات', en: 'Documentation', fr: 'Documentation' },
    lead: { fa: 'مستندات فنی و API همراه Phase 7 منتشر می‌شود.', en: 'Technical and API documentation is published with Phase 7.' }, sections: [],
  },
  {
    slug: 'security', title: { fa: 'امنیت و حفاظت از داده', en: 'Security & Data Protection', fr: 'Sécurité et protection des données' },
    lead: { fa: 'امنیت در سرور و پایگاه داده، نه فقط در رابط کاربری.', en: 'Security in the backend and the database, not only the interface.' },
    sections: [
      s('جداسازی سه‌لایه', 'Three-layer isolation', 'نشست، دسترسی به داده و قیدهای پایگاه داده؛ رکورد شرکت دیگر حتی با شناسه‌ی درست دیده نمی‌شود.', 'Session, data access and database constraints; another company’s record cannot be reached even with its id.'),
      s('ورود امن', 'Secure sign-in', 'رمز با Argon2id، ورود دومرحله‌ای، نشست سمت سرور.', 'Argon2id password hashing, multi-factor authentication, server-side sessions.'),
      s('رمزنگاری داده‌ی حساس', 'Sensitive data encryption', 'کد ملی و حساب بانکی در سطح فیلد رمز می‌شوند.', 'National IDs and bank accounts are encrypted at field level.'),
      s('ردپای کامل', 'Full audit trail', 'هر اقدام مهم، از جمله دسترسی پشتیبانی، ثبت و برای شرکت قابل مشاهده است.', 'Every significant action, including support access, is recorded and visible to the company.'),
    ],
  },
  {
    slug: 'privacy', title: { fa: 'حریم خصوصی', en: 'Privacy Policy', fr: 'Politique de confidentialité' },
    lead: { fa: 'متن نهایی با مشاور حقوقی پیش از عرضه تهیه می‌شود.', en: 'The final text is prepared with legal counsel before launch.' }, sections: [],
  },
  {
    slug: 'terms', title: { fa: 'شرایط استفاده', en: 'Terms of Service', fr: 'Conditions d’utilisation' },
    lead: { fa: 'متن نهایی با مشاور حقوقی پیش از عرضه تهیه می‌شود.', en: 'The final text is prepared with legal counsel before launch.' }, sections: [],
  },
];

export const PLANS = [
  { key: 'starter', name: { fa: 'Starter', en: 'Starter' }, for: { fa: 'تیم‌ها و شرکت‌های کوچک', en: 'Teams and small companies' },
    points: [{ fa: 'تا ۲ ماژول', en: 'Up to 2 modules' }, { fa: 'Company Core', en: 'Company Core' }, { fa: 'گردش تأیید ساده', en: 'Simple approvals' }] },
  { key: 'business', name: { fa: 'Business', en: 'Business' }, for: { fa: 'شرکت‌های متوسط', en: 'Mid-size companies' },
    points: [{ fa: 'ماژول‌های دلخواه یا بسته‌ها', en: 'Any modules or bundles' }, { fa: 'چند نهاد حقوقی', en: 'Multiple legal entities' }, { fa: 'گردش کار پیشرفته', en: 'Advanced workflows' }] },
  { key: 'enterprise', name: { fa: 'Enterprise', en: 'Enterprise' }, for: { fa: 'سازمان‌های بزرگ', en: 'Large organisations' },
    points: [{ fa: 'مجموعه‌ی کامل', en: 'Full suite' }, { fa: 'SSO و پایگاه داده‌ی اختصاصی', en: 'SSO and dedicated database' }, { fa: 'API بیرونی', en: 'External API' }] },
];
