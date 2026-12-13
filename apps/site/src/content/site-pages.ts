/* Generic pages of the public website (product, company, resources, legal) and the plans shown on Pricing.
   Rendered by src/components/Blocks.astro; blocks with their own data take it from catalog.ts.
   Honesty rules: PAX is not released; only the platform foundation and PAX Projects are in development, every
   other module is planned, nothing is available. Features are described in design or roadmap tense.
   Sources: docs/phase1 (TENANCY_MODEL, WORKFLOW_ENGINE, PERMISSION_MODEL, SUBSCRIPTION_MODEL, SECURITY_ARCHITECTURE,
   ARCHITECTURE_BLUEPRINT §3 and §5). Placeholders in brackets are for the owner to complete. */
import type { GenericPage, Plan, T } from './types';

const t = (en: string, fa: string, fr: string): T => ({ en, fa, fr });

/* Owner placeholders */
const OWNER = t('[to be provided by the owner]', '[توسط مالک ارائه می‌شود]', '[à fournir par le propriétaire]');
const TBP = t('[to be provided]', '[ارائه خواهد شد]', '[à fournir]');

/* Statuses used in the security table */
const DESIGNED_DEV = t('Designed; in development', 'طراحی‌شده؛ در حال توسعه', 'Conçu ; en développement');
const DESIGNED = t('Designed', 'طراحی‌شده', 'Conçu');
const PLANNED = t('Planned', 'برنامه‌ریزی‌شده', 'Planifié');

export const PAGES: GenericPage[] = [
  /* ───────────────────────────── product ───────────────────────────── */
  {
    slug: 'platform',
    group: 'product',
    title: t('Platform', 'پلتفرم', 'Plateforme'),
    eyebrow: t('PAX Core and the platform', 'PAX Core و پلتفرم', 'PAX Core et la plateforme'),
    description: t(
      'How the PAX platform is designed: PAX Core, tenant isolation in three layers, modular architecture, one approval engine and a fine-grained permission model.',
      'طراحی پلتفرم PAX: هسته‌ی PAX Core، جداسازی داده‌ی شرکت‌ها در سه لایه، معماری ماژولار، یک موتور گردش کار و تأیید و مدل دسترسی دقیق برای هر نقش.',
      'Conception de la plateforme PAX : PAX Core, isolation des locataires en trois couches, architecture modulaire, moteur de validation unique et droits fins.',
    ),
    lead: t(
      'One foundation under every module: company structure, access, approvals, shared services and languages. It is designed once for every PAX module and is being built now.',
      'یک پایه‌ی مشترک زیر همه‌ی ماژول‌ها: ساختار شرکت، دسترسی، تأییدها، سرویس‌های مشترک و زبان‌ها. یک بار برای همه‌ی ماژول‌های PAX طراحی شده و هم‌اکنون در حال ساخت است.',
      'Un socle commun sous chaque module : structure de l’entreprise, accès, validations, services partagés et langues. Conçu une seule fois pour tous les modules PAX, il est en cours de construction.',
    ),
    blocks: [
      {
        kind: 'ecosystem',
        title: t('One core, twenty modules', 'یک هسته، بیست ماژول', 'Un socle, vingt modules'),
        lead: t(
          'Every module builds on PAX Core and the shared services. Modules connect where it adds value, and none needs another business module to work.',
          'هر ماژول روی PAX Core و سرویس‌های مشترک ساخته می‌شود. ماژول‌ها جایی به هم وصل می‌شوند که ارزش بیافریند و هیچ‌کدام برای کار کردن به ماژول تجاری دیگری نیاز ندارد.',
          'Chaque module repose sur PAX Core et les services partagés. Les modules se connectent là où cela apporte de la valeur, et aucun n’a besoin d’un autre module métier pour fonctionner.',
        ),
      },
      {
        kind: 'prose',
        title: t('PAX Core: Company Core, included', 'PAX Core: هسته‌ی شرکت، همراه هر اشتراک', 'PAX Core : le socle entreprise, inclus'),
        paragraphs: [
          t(
            'PAX Core holds what every module shares: legal entities, organisational units, people, business partners, the project register and roles. Each record exists once and every module refers to it, so a supplier or an employee is never entered twice.',
            'PAX Core داده‌هایی را نگه می‌دارد که همه‌ی ماژول‌ها به آن نیاز دارند: اشخاص حقوقی، واحدهای سازمانی، افراد، طرف‌های تجاری، فهرست پروژه‌ها و نقش‌ها. هر رکورد یک بار ثبت می‌شود و همه‌ی ماژول‌ها به همان ارجاع می‌دهند؛ بنابراین یک تأمین‌کننده یا کارمند هرگز دو بار وارد نمی‌شود.',
            'PAX Core contient ce que tous les modules partagent : entités juridiques, unités organisationnelles, personnes, partenaires commerciaux, registre des projets et rôles. Chaque fiche existe une seule fois et tous les modules s’y réfèrent : un fournisseur ou un salarié n’est jamais saisi deux fois.',
          ),
          t(
            'PAX Core and the shared services are included with every plan and cannot be removed; only the business modules are chosen.',
            'PAX Core و سرویس‌های مشترک همراه هر اشتراک‌اند و حذف نمی‌شوند؛ فقط ماژول‌های تجاری انتخاب می‌شوند.',
            'PAX Core et les services partagés sont inclus dans chaque offre et ne peuvent pas être retirés ; seuls les modules métier sont choisis.',
          ),
        ],
      },
      {
        kind: 'steps',
        title: t('Tenant isolation, designed in three layers', 'جداسازی شرکت‌ها، طراحی‌شده در سه لایه', 'Isolation des locataires, conçue en trois couches'),
        lead: t(
          'PAX is a multi-tenant SaaS: each company is a separate tenant. Each layer is designed to stop, on its own, an error in another layer.',
          'PAX یک SaaS چندمستأجری است: هر شرکت یک مستأجر جداست. هر لایه طوری طراحی شده که به‌تنهایی جلوی خطای لایه‌ی دیگر را بگیرد.',
          'PAX est un SaaS multi-locataire : chaque entreprise est un locataire distinct. Chaque couche est conçue pour arrêter seule une erreur d’une autre couche.',
        ),
        items: [
          {
            title: t('Session', 'نشست', 'Session'),
            text: t(
              'The tenant is taken only from the authenticated session, never from the address, a header or the request body. Every request checks the user’s active membership in that company and the subscription status.',
              'شرکت فقط از نشست احرازشده تعیین می‌شود، هرگز از نشانی، سرآیند یا بدنه‌ی درخواست. هر درخواست با عضویت فعال کاربر در همان شرکت و وضعیت اشتراک سنجیده می‌شود.',
              'Le locataire provient uniquement de la session authentifiée, jamais de l’adresse, d’un en-tête ou du corps de la requête. Chaque requête vérifie l’adhésion active de l’utilisateur à l’entreprise et l’état de l’abonnement.',
            ),
          },
          {
            title: t('Scoped data access', 'دسترسی محدودشده به داده', 'Accès aux données cloisonné'),
            text: t(
              'Modules never query the database directly. A scoped data layer adds the tenant to every read, write, update and delete; an unscoped query fails.',
              'ماژول‌ها هرگز مستقیم به پایگاه داده دسترسی ندارند. یک لایه‌ی دسترسی محدودشده شناسه‌ی شرکت را به همه‌ی خواندن‌ها، نوشتن‌ها، به‌روزرسانی‌ها و حذف‌ها می‌افزاید؛ پرس‌وجوی بدون محدوده خطا می‌دهد.',
              'Les modules n’interrogent jamais la base directement. Une couche d’accès cloisonnée ajoute le locataire à chaque lecture, écriture, mise à jour et suppression ; une requête non cloisonnée échoue.',
            ),
          },
          {
            title: t('Database checks', 'کنترل در پایگاه داده', 'Contrôles en base de données'),
            text: t(
              'Every business table carries the tenant in its keys, and every reference between records includes it, so the database itself rejects a link to another company’s data.',
              'شناسه‌ی شرکت در کلیدهای همه‌ی جدول‌های تجاری هست و هر ارجاع میان رکوردها آن را دربر دارد؛ بنابراین خود پایگاه داده پیوند به داده‌ی شرکت دیگر را رد می‌کند.',
              'Chaque table métier porte le locataire dans ses clés, et chaque référence entre enregistrements l’inclut : la base elle-même refuse tout lien vers les données d’une autre entreprise.',
            ),
          },
        ],
      },
      {
        kind: 'cards',
        title: t('Modular architecture', 'معماری ماژولار', 'Architecture modulaire'),
        cols: 2,
        items: [
          {
            icon: 'core',
            title: t('Hard boundaries', 'مرزهای سخت', 'Frontières strictes'),
            text: t(
              'Each module owns its data and its rules. No module reads another module’s tables.',
              'هر ماژول مالک داده و قواعد خود است. هیچ ماژولی جدول‌های ماژول دیگر را نمی‌خواند.',
              'Chaque module possède ses données et ses règles. Aucun module ne lit les tables d’un autre.',
            ),
          },
          {
            icon: 'workflow',
            title: t('Public interfaces', 'رابط‌های عمومی', 'Interfaces publiques'),
            text: t(
              'Modules ask each other for information only through published interfaces, so one can change inside without breaking the others.',
              'ماژول‌ها فقط از راه رابط‌های منتشرشده از یکدیگر اطلاعات می‌گیرند؛ بنابراین هر ماژول می‌تواند درون خود تغییر کند، بی‌آنکه بقیه از کار بیفتند.',
              'Les modules ne s’échangent des informations que par des interfaces publiées : l’un peut évoluer sans casser les autres.',
            ),
          },
          {
            icon: 'correspondence',
            title: t('Domain events with an outbox', 'رویدادهای دامنه با صندوق خروجی', 'Événements métier avec outbox'),
            text: t(
              'When something is approved, the module records an event in the same transaction as the change, then publishes it. Receiving modules process each event once, even if it arrives twice.',
              'وقتی چیزی تأیید می‌شود، ماژول رویداد را در همان تراکنش تغییر ثبت و سپس منتشر می‌کند. ماژول‌های گیرنده هر رویداد را فقط یک بار پردازش می‌کنند، حتی اگر دو بار برسد.',
              'Lorsqu’un élément est validé, le module enregistre un événement dans la même transaction que la modification, puis le publie. Les modules destinataires traitent chaque événement une seule fois, même s’il arrive deux fois.',
            ),
          },
          {
            icon: 'security',
            title: t('Entitlements per company', 'فعال‌سازی ماژول برای هر شرکت', 'Droits d’usage par entreprise'),
            text: t(
              'Each module is switched on per company through entitlements checked on the server. Switching a module off never deletes data: it becomes read-only, then hidden, and stays exportable.',
              'هر ماژول برای هر شرکت جداگانه و بر پایه‌ی اشتراک فعال می‌شود و این حق در سرور سنجیده می‌شود. غیرفعال شدن ماژول هرگز داده را حذف نمی‌کند: نخست فقط‌خواندنی و سپس پنهان می‌شود و قابل خروجی‌گرفتن می‌ماند.',
              'Chaque module est activé par entreprise via des droits d’usage vérifiés côté serveur. Désactiver un module ne supprime jamais de données : elles passent en lecture seule, puis sont masquées, et restent exportables.',
            ),
          },
        ],
      },
      {
        kind: 'cards',
        title: t('Workflow & Approval engine', 'موتور گردش کار و تأیید', 'Moteur de workflows et de validations'),
        lead: t(
          'One engine for every document that needs a decision, in every module.',
          'یک موتور برای هر سندی که در هر ماژول به تصمیم نیاز دارد.',
          'Un seul moteur pour chaque document qui appelle une décision, dans tous les modules.',
        ),
        cols: 3,
        items: [
          {
            title: t('Templates', 'الگوها', 'Modèles'),
            text: t(
              'Versioned approval templates per document type; changing a template never alters requests already under way.',
              'الگوهای تأیید نسخه‌دار برای هر نوع سند؛ تغییر الگو درخواست‌های در جریان را تغییر نمی‌دهد.',
              'Modèles de validation versionnés par type de document ; modifier un modèle ne change pas les demandes en cours.',
            ),
          },
          {
            title: t('Route resolution', 'تعیین مسیر', 'Résolution du circuit'),
            text: t(
              'Routes resolved on the server from conditions such as amount, category, legal entity or project, and from roles in scope.',
              'مسیر در سرور و بر پایه‌ی شرط‌هایی مانند مبلغ، دسته، شخص حقوقی یا پروژه و نقش‌های هر محدوده تعیین می‌شود.',
              'Circuit déterminé côté serveur selon des conditions comme le montant, la catégorie, l’entité juridique ou le projet, et selon les rôles du périmètre.',
            ),
          },
          {
            title: t('Delegation', 'جانشینی', 'Délégation'),
            text: t(
              'Time-bound substitutes for absences, recorded and visible on every action they take.',
              'جانشین زمان‌دار برای دوره‌ی غیبت، با ثبت و نمایش روی هر اقدامی که انجام می‌دهد.',
              'Suppléants limités dans le temps pour les absences, tracés et visibles sur chacune de leurs actions.',
            ),
          },
          {
            title: t('Deadlines and escalation', 'مهلت و ارجاع به سطح بالاتر', 'Délais et escalade'),
            text: t(
              'Deadlines per step, reminders, and escalation when a decision is overdue.',
              'مهلت برای هر مرحله، یادآوری و ارجاع به سطح بالاتر هنگام تأخیر در تصمیم.',
              'Délais par étape, rappels et escalade lorsqu’une décision tarde.',
            ),
          },
          {
            title: t('Approval authority', 'سقف اختیار', 'Pouvoir de validation'),
            text: t(
              'Limits per role or person, by category, scope and effective date, kept separate from permissions: an action needs the permission, a place in the step and enough authority.',
              'سقف اختیار برای هر نقش یا فرد، بر پایه‌ی دسته، محدوده و تاریخ اعتبار و جدا از مجوزها: هر اقدام به مجوز، حضور در مرحله و اختیار کافی نیاز دارد.',
              'Plafonds par rôle ou par personne, par catégorie, périmètre et date d’effet, distincts des droits : une action exige le droit, une place dans l’étape et un pouvoir suffisant.',
            ),
          },
          {
            title: t('Full history', 'سابقه‌ی کامل', 'Historique complet'),
            text: t(
              'Every decision is recorded with who, when, under which rule and with which comment.',
              'هر تصمیم با نام تصمیم‌گیرنده، زمان، قاعده‌ی به‌کاررفته و توضیح ثبت می‌شود.',
              'Chaque décision est tracée : qui, quand, selon quelle règle et avec quel commentaire.',
            ),
          },
        ],
      },
      {
        kind: 'table',
        title: t('Permission model', 'مدل دسترسی', 'Modèle de droits'),
        lead: t(
          'Access is denied by default and checked on the server for every action.',
          'دسترسی به‌طور پیش‌فرض بسته است و برای هر اقدام در سرور سنجیده می‌شود.',
          'L’accès est refusé par défaut et vérifié côté serveur à chaque action.',
        ),
        head: [t('Element', 'جزء', 'Élément'), t('How it is designed', 'نحوه‌ی طراحی', 'Conception')],
        rows: [
          [
            t('Roles', 'نقش‌ها', 'Rôles'),
            t(
              'Permissions are defined by each module; each company builds its roles from them, starting from ready templates, without code.',
              'مجوزها را هر ماژول تعریف می‌کند؛ هر شرکت نقش‌های خود را از روی الگوهای آماده و بدون برنامه‌نویسی می‌سازد.',
              'Les droits sont définis par chaque module ; chaque entreprise compose ses rôles à partir de modèles prêts à l’emploi, sans code.',
            ),
          ],
          [
            t('Scope per grant', 'محدوده برای هر انتساب', 'Périmètre par attribution'),
            t(
              'Each role assignment has its own scope: whole company, legal entity, project or own records. Two roles never widen each other’s scope.',
              'هر انتساب نقش محدوده‌ی خود را دارد: کل شرکت، شخص حقوقی، پروژه یا فقط رکوردهای خود فرد. دو نقش هرگز محدوده‌ی یکدیگر را گسترده نمی‌کنند.',
              'Chaque attribution de rôle a son périmètre : toute l’entreprise, une entité juridique, un projet ou ses propres enregistrements. Deux rôles n’élargissent jamais le périmètre l’un de l’autre.',
            ),
          ],
          [
            t('Sensitive data classes', 'دسته‌های داده‌ی حساس', 'Classes de données sensibles'),
            t(
              'Salaries, personal identifiers, bank accounts, budgets and contract financials need an explicit permission of their own; without it, values are masked everywhere.',
              'حقوق و دستمزد، شناسه‌های شخصی، حساب‌های بانکی، بودجه و ارقام مالی قرارداد مجوز صریح جداگانه می‌خواهند؛ بدون آن، مقادیر همه‌جا پوشیده می‌مانند.',
              'Salaires, identifiants personnels, comptes bancaires, budgets et montants des contrats exigent un droit explicite ; sans lui, les valeurs sont masquées partout.',
            ),
          ],
          [
            t('Separation of duties', 'تفکیک وظایف', 'Séparation des tâches'),
            t(
              'Rules such as “the requester cannot approve their own request” apply to everyone, administrators included.',
              'قواعدی مانند «درخواست‌کننده نمی‌تواند درخواست خود را تأیید کند» برای همه، حتی مدیران سامانه، اجرا می‌شود.',
              'Des règles comme « le demandeur ne peut pas valider sa propre demande » s’appliquent à tous, administrateurs compris.',
            ),
          ],
          [
            t('Support access', 'دسترسی پشتیبانی', 'Accès du support'),
            t(
              'The PAX team has no default access to customer data. Support access is requested with a reason, time-limited, read-only by default and recorded in an audit trail the customer can see.',
              'تیم PAX به‌طور پیش‌فرض به داده‌ی مشتری دسترسی ندارد. دسترسی پشتیبانی با ذکر دلیل درخواست می‌شود، زمان‌دار و به‌طور پیش‌فرض فقط‌خواندنی است و در ردپای ممیزی‌ای ثبت می‌شود که مشتری آن را می‌بیند.',
              'L’équipe PAX n’a aucun accès par défaut aux données des clients. L’accès du support est demandé avec un motif, limité dans le temps, en lecture seule par défaut et tracé dans un journal visible par le client.',
            ),
          ],
        ],
      },
      {
        kind: 'cards',
        title: t('Shared services', 'سرویس‌های مشترک', 'Services partagés'),
        lead: t(
          'Built once in the platform and used the same way by every module.',
          'یک بار در پلتفرم ساخته می‌شوند و همه‌ی ماژول‌ها به یک شکل از آن‌ها استفاده می‌کنند.',
          'Construits une fois dans la plateforme et utilisés de la même façon par tous les modules.',
        ),
        cols: 4,
        items: [
          { title: t('Numbering', 'شماره‌گذاری', 'Numérotation'), text: t('Configurable document numbers, never duplicated.', 'شماره‌گذاری قابل تنظیم اسناد، بدون تکرار.', 'Numérotation configurable des documents, sans doublon.') },
          { title: t('Documents and files', 'اسناد و فایل‌ها', 'Documents et fichiers'), text: t('Files, versions, document templates and attachments.', 'فایل، نسخه، قالب سند و پیوست.', 'Fichiers, versions, modèles de documents et pièces jointes.') },
          { title: t('Notifications', 'اعلان‌ها', 'Notifications'), text: t('In-app and email alerts for tasks and decisions.', 'اعلان درون‌برنامه و ایمیل برای کارها و تصمیم‌ها.', 'Alertes dans l’application et par e-mail pour les tâches et décisions.') },
          { title: t('Calendar', 'تقویم', 'Calendrier'), text: t('Working days, holidays and deadlines, in Solar Hijri or Gregorian.', 'روزهای کاری، تعطیلات و مهلت‌ها به هجری خورشیدی یا میلادی.', 'Jours ouvrés, jours fériés et échéances, en calendrier hégirien solaire ou grégorien.') },
          { title: t('Exchange rates (FX)', 'نرخ ارز', 'Taux de change'), text: t('Rates stored with each transaction that needs them.', 'نرخ ارز ثبت‌شده همراه هر تراکنشی که به آن نیاز دارد.', 'Taux enregistrés avec chaque opération qui en a besoin.') },
          { title: t('Import and export', 'ورود و خروج داده', 'Import et export'), text: t('Structured import and export of each company’s own data.', 'ورود و خروج ساخت‌یافته‌ی داده‌های خود هر شرکت.', 'Import et export structurés des données propres à chaque entreprise.') },
          { icon: 'reporting', title: t('Reporting', 'گزارش‌گیری', 'Reporting'), text: t('Reports and dashboards that respect every permission.', 'گزارش و داشبوردی که همه‌ی مجوزها را رعایت می‌کند.', 'Rapports et tableaux de bord qui respectent tous les droits.') },
          { title: t('Search', 'جست‌وجو', 'Recherche'), text: t('One search across modules, limited to what you may see.', 'یک جست‌وجو در همه‌ی ماژول‌ها، محدود به آنچه اجازه‌ی دیدنش را دارید.', 'Une recherche dans tous les modules, limitée à ce que vous pouvez voir.') },
          { icon: 'security', title: t('Audit', 'ممیزی', 'Audit'), text: t('A trail of sign-ins, changes and decisions.', 'ردپای ورودها، تغییرات و تصمیم‌ها.', 'Une trace des connexions, modifications et décisions.') },
          { icon: 'languages', title: t('Localization', 'بومی‌سازی', 'Localisation'), text: t('Persian, English and French; right-to-left and left-to-right; Solar Hijri and Gregorian dates.', 'فارسی، انگلیسی و فرانسوی؛ راست‌به‌چپ و چپ‌به‌راست؛ تاریخ هجری خورشیدی و میلادی.', 'Persan, anglais et français ; droite-à-gauche et gauche-à-droite ; dates hégiriennes solaires et grégoriennes.') },
        ],
      },
      {
        kind: 'rows',
        title: t('Where the platform stands', 'وضعیت پلتفرم', 'Où en est la plateforme'),
        items: [
          {
            status: 'in-development',
            title: t('Platform foundation', 'پایه‌ی پلتفرم', 'Socle de la plateforme'),
            text: t(
              'PAX Core, tenant isolation and the permission model, built together with PAX Projects.',
              'PAX Core، جداسازی شرکت‌ها و مدل دسترسی، که همراه با PAX Projects ساخته می‌شوند.',
              'PAX Core, l’isolation des locataires et le modèle de droits, construits en même temps que PAX Projects.',
            ),
          },
          {
            status: 'in-development',
            title: t('Workflow & Approval engine', 'موتور گردش کار و تأیید', 'Moteur de workflows et de validations'),
            text: t('Part of the platform foundation.', 'بخشی از پایه‌ی پلتفرم.', 'Fait partie du socle de la plateforme.'),
          },
          {
            status: 'in-development',
            title: t('Shared services', 'سرویس‌های مشترک', 'Services partagés'),
            text: t(
              'Built step by step, as the first modules need them.',
              'گام‌به‌گام و هم‌زمان با نیاز نخستین ماژول‌ها ساخته می‌شوند.',
              'Construits progressivement, au rythme des besoins des premiers modules.',
            ),
          },
          {
            status: 'in-development',
            title: t('Multilingual interface', 'رابط چندزبانه', 'Interface multilingue'),
            text: t(
              'Persian, English and French, right-to-left and left-to-right layouts, Solar Hijri and Gregorian calendars, from the first screen.',
              'فارسی، انگلیسی و فرانسوی، چیدمان راست‌به‌چپ و چپ‌به‌راست و تقویم هجری خورشیدی و میلادی، از نخستین صفحه.',
              'Persan, anglais et français, mises en page de droite à gauche et de gauche à droite, calendriers hégirien solaire et grégorien, dès le premier écran.',
            ),
          },
          {
            status: 'planned',
            title: t('External API and webhooks', 'API بیرونی و وب‌هوک', 'API externe et webhooks'),
            text: t('Designed in the architecture; not available.', 'در معماری طراحی شده؛ در دسترس نیست.', 'Prévus dans l’architecture ; non disponibles.'),
          },
          {
            status: 'planned',
            title: t('Single sign-on', 'ورود یکپارچه', 'Authentification unique'),
            text: t('Planned for large companies and groups.', 'برای شرکت‌های بزرگ و گروه‌ها برنامه‌ریزی شده است.', 'Planifiée pour les grandes entreprises et les groupes.'),
          },
        ],
      },
      { kind: 'cta' },
    ],
  },

  {
    slug: 'solutions',
    group: 'product',
    title: t('Solutions', 'راه‌حل‌ها', 'Solutions'),
    eyebrow: t('For every size and way of working', 'برای هر اندازه و هر شیوه‌ی کار', 'Pour chaque taille et chaque façon de travailler'),
    description: t(
      'How PAX is designed for small, mid-size and large companies, project-based or not, and which modules each role, from finance to executives, can start with.',
      'PAX چگونه برای شرکت‌های کوچک، متوسط و بزرگ، پروژه‌محور یا غیرپروژه‌ای، طراحی شده و هر نقش، از مالی تا مدیران ارشد، با کدام ماژول‌ها می‌تواند شروع کند.',
      'Comment PAX est conçu pour les petites, moyennes et grandes entreprises, organisées en projets ou non, et par quels modules chaque fonction peut commencer.',
    ),
    lead: t(
      'PAX is designed to start where you are: one module for one team, or connected modules for a group of companies. Projects are optional.',
      'PAX طوری طراحی شده که از همان جایی که هستید شروع کنید: یک ماژول برای یک تیم، یا ماژول‌های متصل برای یک گروه شرکت. پروژه اختیاری است.',
      'PAX est conçu pour partir de votre situation : un module pour une équipe, ou des modules connectés pour un groupe de sociétés. Les projets sont facultatifs.',
    ),
    blocks: [
      {
        kind: 'cards',
        title: t('By company size', 'بر پایه‌ی اندازه‌ی شرکت', 'Selon la taille de l’entreprise'),
        cols: 3,
        items: [
          {
            title: t('Small companies', 'شرکت‌های کوچک', 'Petites entreprises'),
            text: t(
              'Start with one module and PAX Core: simple one-step approvals, a single legal entity, and room to add modules later.',
              'با یک ماژول و PAX Core شروع کنید: تأیید ساده‌ی یک‌مرحله‌ای، یک شخص حقوقی و امکان افزودن ماژول در آینده.',
              'Commencez avec un module et PAX Core : validations simples en une étape, une seule entité juridique et la possibilité d’ajouter des modules ensuite.',
            ),
          },
          {
            title: t('Mid-size companies', 'شرکت‌های متوسط', 'Entreprises de taille moyenne'),
            text: t(
              'Several connected modules, several legal entities, routed approvals with authority limits, and reports across departments.',
              'چند ماژول متصل، چند شخص حقوقی، مسیرهای تأیید با سقف اختیار و گزارش‌هایی که چند واحد را پوشش می‌دهند.',
              'Plusieurs modules connectés, plusieurs entités juridiques, des circuits de validation avec plafonds et des rapports transverses.',
            ),
          },
          {
            title: t('Large companies and groups', 'شرکت‌های بزرگ و گروه‌ها', 'Grandes entreprises et groupes'),
            text: t(
              'All modules across many legal entities, a group-wide view through scoped permissions, and options planned on request, such as a dedicated database or single sign-on.',
              'همه‌ی ماژول‌ها در چندین شخص حقوقی، دید کل گروه از راه مجوزهای محدوده‌دار و گزینه‌هایی که بنا به درخواست برنامه‌ریزی شده‌اند، مانند پایگاه داده‌ی اختصاصی یا ورود یکپارچه.',
              'Tous les modules sur de nombreuses entités juridiques, une vue groupe grâce aux droits par périmètre, et des options prévues sur demande, comme une base dédiée ou l’authentification unique.',
            ),
          },
        ],
      },
      {
        kind: 'cards',
        title: t('With or without projects', 'با پروژه یا بدون پروژه', 'Avec ou sans projets'),
        lead: t(
          'No project or head-office structure is required. Modules work at company level; projects appear only if you create them.',
          'به ساختار پروژه یا دفتر مرکزی نیازی نیست. ماژول‌ها در سطح شرکت کار می‌کنند و پروژه فقط وقتی ظاهر می‌شود که آن را بسازید.',
          'Aucune structure de projet ni de siège n’est requise. Les modules fonctionnent au niveau de l’entreprise ; les projets n’apparaissent que si vous en créez.',
        ),
        cols: 2,
        items: [
          {
            icon: 'project-controls',
            title: t('Project-based companies', 'شرکت‌های پروژه‌محور', 'Entreprises organisées en projets'),
            text: t(
              'Engineering, construction, EPC or consulting firms manage each project in its own workspace, while finance, HR and procurement keep a company-wide view.',
              'شرکت‌های مهندسی، ساخت، EPC یا مشاوره هر پروژه را در فضای کاری خودش مدیریت می‌کنند، در حالی که مالی، منابع انسانی و خرید دید کل شرکت را حفظ می‌کنند.',
              'Les sociétés d’ingénierie, de construction, EPC ou de conseil gèrent chaque projet dans son propre espace, tandis que la finance, les RH et les achats gardent une vue d’ensemble.',
            ),
          },
          {
            icon: 'company-management',
            title: t('Non-project companies', 'شرکت‌های غیرپروژه‌ای', 'Entreprises sans projets'),
            text: t(
              'Manufacturers, service firms and operators use Finance, HR, HSEQ, Procurement, Equipment, Correspondence and Management at company level, with no project to set up.',
              'تولیدکنندگان، شرکت‌های خدماتی و بهره‌برداران از ماژول‌های مالی، منابع انسانی، HSEQ، خرید، ماشین‌آلات، مکاتبات و مدیریت در سطح شرکت استفاده می‌کنند، بی‌آنکه پروژه‌ای تعریف کنند.',
              'Industriels, sociétés de services et exploitants utilisent Finance, RH, HSEQ, Achats, Équipements, Correspondance et Management au niveau de l’entreprise, sans projet à créer.',
            ),
          },
        ],
      },
      {
        kind: 'note',
        text: t(
          '18 of the 20 modules work company-wide or in a site, plant or warehouse. Only PAX Projects and PAX Engineering need a project.',
          '۱۸ ماژول از ۲۰ ماژول در سطح شرکت یا در یک سایت، نیروگاه یا انبار کار می‌کنند. فقط PAX Projects و PAX Engineering به پروژه نیاز دارند.',
          '18 des 20 modules fonctionnent à l’échelle de l’entreprise ou d’un site, d’une centrale ou d’un entrepôt. Seuls PAX Projects et PAX Engineering nécessitent un projet.',
        ),
      },
      {
        kind: 'table',
        title: t('By role', 'بر پایه‌ی نقش', 'Par fonction'),
        lead: t(
          'Suggested starting points. Every module can be used alone or combined with others.',
          'نقطه‌های شروع پیشنهادی. هر ماژول به‌تنهایی یا در کنار ماژول‌های دیگر قابل استفاده است.',
          'Points de départ suggérés. Chaque module s’utilise seul ou combiné à d’autres.',
        ),
        head: [t('Role', 'نقش', 'Fonction'), t('What matters', 'آنچه اهمیت دارد', 'Enjeux'), t('Suggested modules', 'ماژول‌های پیشنهادی', 'Modules suggérés')],
        rows: [
          [
            t('Finance and CFO', 'مالی و مدیر مالی', 'Finance et direction financière'),
            t('Entries from approved work, commitments, cash and closing', 'سند از کار تأییدشده، تعهدات، نقدینگی و بستن دوره', 'Écritures issues du travail validé, engagements, trésorerie et clôture'),
            t('PAX Finance, PAX Procurement, PAX Management', 'PAX Finance، PAX Procurement، PAX Management', 'PAX Finance, PAX Procurement, PAX Management'),
          ],
          [
            t('Human resources', 'منابع انسانی', 'Ressources humaines'),
            t('People records, attendance, payroll and protected personal data', 'پرونده‌ی کارکنان، حضور، حقوق و حفاظت از داده‌ی شخصی', 'Dossiers du personnel, présences, paie et protection des données personnelles'),
            t('PAX HR, PAX Finance', 'PAX HR، PAX Finance', 'PAX HR, PAX Finance'),
          ],
          [
            t('HSE and quality', 'ایمنی، بهداشت، محیط زیست و کیفیت', 'HSE et qualité'),
            t('Inspections, incidents, non-conformities and corrective actions', 'بازرسی، رویداد، عدم انطباق و اقدام اصلاحی', 'Inspections, incidents, non-conformités et actions correctives'),
            t('PAX HSEQ, PAX Site, PAX Equipment', 'PAX HSEQ، PAX Site، PAX Equipment', 'PAX HSEQ, PAX Site, PAX Equipment'),
          ],
          [
            t('Procurement', 'خرید و تأمین', 'Achats'),
            t('Requests, quotations, orders and receipts with approvals', 'درخواست، استعلام، سفارش و رسید همراه با تأیید', 'Demandes, consultations, commandes et réceptions avec validations'),
            t('PAX Procurement, PAX Finance, PAX Contracts', 'PAX Procurement، PAX Finance، PAX Contracts', 'PAX Procurement, PAX Finance, PAX Contracts'),
          ],
          [
            t('Operations', 'عملیات', 'Opérations'),
            t('Daily activity, equipment, stores and correspondence', 'فعالیت روزانه، ماشین‌آلات، انبار و مکاتبات', 'Activité quotidienne, équipements, magasins et correspondance'),
            t('PAX Site, PAX Equipment, PAX Correspondence', 'PAX Site، PAX Equipment، PAX Correspondence', 'PAX Site, PAX Equipment, PAX Correspondence'),
          ],
          [
            t('Project management office', 'دفتر مدیریت پروژه', 'Bureau de gestion de projets'),
            t('Schedules, progress, earned value, contracts and subcontractors', 'برنامه‌ی زمانی، پیشرفت، ارزش کسب‌شده، قراردادها و پیمانکاران', 'Plannings, avancement, valeur acquise, contrats et sous-traitants'),
            t('PAX Projects, PAX Contracts, PAX Subcontracts, PAX Engineering', 'PAX Projects، PAX Contracts، PAX Subcontracts، PAX Engineering', 'PAX Projects, PAX Contracts, PAX Subcontracts, PAX Engineering'),
          ],
          [
            t('Executives', 'مدیران ارشد', 'Direction générale'),
            t('One read-only view across companies, projects and people', 'یک دید فقط‌خواندنی بر شرکت‌ها، پروژه‌ها و نیروی انسانی', 'Une vue en lecture seule sur les sociétés, les projets et les équipes'),
            t('PAX Management', 'PAX Management', 'PAX Management'),
          ],
        ],
      },
      { kind: 'modules', title: t('All modules', 'همه‌ی ماژول‌ها', 'Tous les modules') },
      { kind: 'cta' },
    ],
  },

  {
    slug: 'industries',
    group: 'product',
    title: t('Industries', 'صنایع', 'Secteurs'),
    eyebrow: t('Built for many industries', 'برای صنایع گوناگون', 'Pour de nombreux secteurs'),
    description: t(
      'PAX is designed for engineering, EPC, construction, manufacturing, energy and professional services, with suggested starting modules for each industry.',
      'PAX برای شرکت‌های مهندسی، EPC، ساختمان و زیرساخت، تولید، انرژی و خدمات حرفه‌ای طراحی شده است، همراه با ماژول‌های پیشنهادی برای شروع در هر صنعت.',
      'PAX est conçu pour l’ingénierie, l’EPC, la construction, l’industrie, l’énergie et les services, avec des modules de départ suggérés pour chaque secteur.',
    ),
    lead: t(
      'The same modules serve very different companies. What changes from one industry to another is configuration: forms, approval routes, numbering and roles.',
      'همان ماژول‌ها به شرکت‌های بسیار متفاوت خدمت می‌کنند. آنچه از صنعتی به صنعت دیگر تغییر می‌کند پیکربندی است: فرم‌ها، مسیرهای تأیید، شماره‌گذاری و نقش‌ها.',
      'Les mêmes modules servent des entreprises très différentes. D’un secteur à l’autre, seule la configuration change : formulaires, circuits de validation, numérotation et rôles.',
    ),
    blocks: [
      { kind: 'industries', title: t('Industries we design for', 'صنایعی که برایشان طراحی می‌کنیم', 'Les secteurs visés') },
      {
        kind: 'rows',
        title: t('How to read this page', 'این صفحه را چگونه بخوانید', 'Comment lire cette page'),
        items: [
          {
            title: t('Suggestions, not requirements', 'پیشنهاد، نه الزام', 'Des suggestions, pas des obligations'),
            text: t(
              'Starting modules show a typical first step. Any module can be chosen alone, in any industry.',
              'ماژول‌های شروع، یک گام نخست معمول را نشان می‌دهند. در هر صنعت می‌توان هر ماژول را به‌تنهایی انتخاب کرد.',
              'Les modules de départ indiquent une première étape courante. Tout module peut être choisi seul, quel que soit le secteur.',
            ),
          },
          {
            title: t('One product, no industry editions', 'یک محصول، بدون نسخه‌ی جدا برای هر صنعت', 'Un seul produit, sans éditions sectorielles'),
            text: t(
              'There are no separate industry versions. Industry needs are met through configuration of the same platform.',
              'نسخه‌ی جداگانه‌ای برای هر صنعت وجود ندارد. نیازهای هر صنعت با پیکربندی همان پلتفرم برآورده می‌شود.',
              'Il n’existe pas de versions sectorielles distinctes. Les besoins de chaque secteur sont couverts par la configuration de la même plateforme.',
            ),
          },
          {
            title: t('Your industry is not listed?', 'صنعت شما در فهرست نیست؟', 'Votre secteur n’est pas listé ?'),
            text: t(
              'The horizontal modules are designed for most organisations. Tell us about your context through early access.',
              'ماژول‌های افقی برای بیشتر سازمان‌ها طراحی شده‌اند. شرایط خود را از راه دسترسی زودهنگام با ما در میان بگذارید.',
              'Les modules transverses sont conçus pour la plupart des organisations. Présentez-nous votre contexte via l’accès anticipé.',
            ),
          },
        ],
      },
      { kind: 'cta' },
    ],
  },

  {
    slug: 'integrations',
    group: 'product',
    title: t('Integrations', 'یکپارچگی', 'Intégrations'),
    eyebrow: t('How modules connect', 'ماژول‌ها چگونه به هم وصل می‌شوند', 'Comment les modules se connectent'),
    description: t(
      'How PAX modules are designed to connect through domain events, why every connection is optional, and the status of the external API, webhooks and import.',
      'ماژول‌های PAX چگونه از راه رویدادهای دامنه به هم وصل می‌شوند، چرا هر اتصال اختیاری است و API بیرونی، وب‌هوک و ورود داده در چه وضعیتی قرار دارند.',
      'Comment les modules PAX sont conçus pour se connecter par événements métier, pourquoi chaque connexion est facultative, et où en sont l’API externe et l’import.',
    ),
    lead: t(
      'When work is approved in one module, the modules that need it are updated without re-typing. Each connection is defined in the architecture, and each one is optional.',
      'وقتی کاری در یک ماژول تأیید می‌شود، ماژول‌هایی که به آن نیاز دارند بدون ثبت دوباره به‌روز می‌شوند. هر اتصال در معماری تعریف شده و هر کدام اختیاری است.',
      'Lorsqu’un travail est validé dans un module, les modules concernés sont mis à jour sans ressaisie. Chaque connexion est définie dans l’architecture, et chacune est facultative.',
    ),
    blocks: [
      { kind: 'flows', events: true, title: t('Connected flows', 'جریان‌های متصل', 'Flux connectés') },
      {
        kind: 'rows',
        title: t('How connections work', 'اتصال‌ها چگونه کار می‌کنند', 'Fonctionnement des connexions'),
        items: [
          {
            title: t('Defined in the architecture', 'تعریف‌شده در معماری', 'Définies dans l’architecture'),
            text: t(
              'Each connection is a named domain event, such as an approved daily report or a finalised payroll, with one publishing module and known receivers.',
              'هر اتصال یک رویداد دامنه‌ی نام‌دار است، مانند تأیید گزارش روزانه یا نهایی‌شدن حقوق، با یک ماژول منتشرکننده و گیرندگان مشخص.',
              'Chaque connexion est un événement métier nommé, comme un rapport journalier validé ou une paie clôturée, avec un module émetteur et des destinataires connus.',
            ),
          },
          {
            title: t('Reliable by design', 'قابل اتکا در طراحی', 'Fiables par conception'),
            text: t(
              'Events are saved in the same transaction as the change and then delivered; each receiver processes an event only once.',
              'رویدادها در همان تراکنش تغییر ذخیره و سپس تحویل داده می‌شوند؛ هر گیرنده هر رویداد را فقط یک بار پردازش می‌کند.',
              'Les événements sont enregistrés dans la même transaction que la modification, puis livrés ; chaque destinataire ne traite un événement qu’une fois.',
            ),
          },
          {
            title: t('Every connection is optional', 'همه‌ی اتصال‌ها اختیاری‌اند', 'Toutes les connexions sont facultatives'),
            text: t(
              'A module never requires another business module. If the receiving module is not used, nothing breaks: the event is simply not consumed.',
              'هیچ ماژولی به ماژول تجاری دیگری وابسته نیست. اگر ماژول گیرنده استفاده نشود، چیزی از کار نمی‌افتد: رویداد فقط مصرف نمی‌شود.',
              'Un module n’exige jamais un autre module métier. Si le module destinataire n’est pas utilisé, rien ne casse : l’événement n’est simplement pas consommé.',
            ),
          },
          {
            title: t('A fallback for each case', 'راه جایگزین برای هر حالت', 'Une solution de repli pour chaque cas'),
            text: t(
              'Without PAX Projects, PAX HR or PAX Contracts, progress, attendance and quantities from daily reports are entered manually. Without PAX Finance, procurement runs up to goods receipt and client statements are recorded in your external accounting.',
              'بدون PAX Projects، PAX HR یا PAX Contracts، پیشرفت، حضور و مقادیر گزارش روزانه به‌صورت دستی ثبت می‌شوند. بدون PAX Finance، فرایند خرید تا رسید کالا پیش می‌رود و صورت‌وضعیت کارفرما در حسابداری بیرونی شما ثبت می‌شود.',
              'Sans PAX Projects, PAX HR ou PAX Contracts, l’avancement, les présences et les quantités des rapports journaliers sont saisis manuellement. Sans PAX Finance, les achats vont jusqu’à la réception et les situations client sont enregistrées dans votre comptabilité externe.',
            ),
          },
        ],
      },
      {
        kind: 'rows',
        title: t('External connections', 'اتصال‌های بیرونی', 'Connexions externes'),
        items: [
          {
            status: 'planned',
            title: t('External API', 'API بیرونی', 'API externe'),
            text: t(
              'A documented, versioned API for other systems, with the same permission checks as users.',
              'یک API مستند و نسخه‌دار برای سامانه‌های دیگر، با همان کنترل مجوزی که برای کاربران اعمال می‌شود.',
              'Une API documentée et versionnée pour les autres systèmes, soumise aux mêmes contrôles de droits que les utilisateurs.',
            ),
          },
          {
            status: 'planned',
            title: t('Webhooks', 'وب‌هوک', 'Webhooks'),
            text: t(
              'Notifications to your own systems when selected events happen.',
              'اطلاع‌رسانی به سامانه‌های خود شما هنگام وقوع رویدادهای منتخب.',
              'Des notifications vers vos propres systèmes lors d’événements choisis.',
            ),
          },
          {
            status: 'planned',
            title: t('Import and export', 'ورود و خروج داده', 'Import et export'),
            text: t(
              'Structured files to bring existing data in and to take your data out at any time.',
              'فایل‌های ساخت‌یافته برای ورود داده‌های موجود و خروج داده‌های شما در هر زمان.',
              'Des fichiers structurés pour reprendre vos données existantes et récupérer vos données à tout moment.',
            ),
          },
        ],
      },
      {
        kind: 'note',
        text: t(
          'The external API and webhooks are planned, not available. Import and export are planned too. Connections between PAX modules are part of the platform foundation, now in development.',
          'API بیرونی و وب‌هوک برنامه‌ریزی‌شده‌اند و در دسترس نیستند. ورود و خروج داده نیز برنامه‌ریزی‌شده است. اتصال میان ماژول‌های PAX بخشی از پایه‌ی پلتفرم است که اکنون در حال توسعه است.',
          'L’API externe et les webhooks sont planifiés, et non disponibles. L’import et l’export sont également planifiés. Les connexions entre modules PAX font partie du socle de la plateforme, en cours de développement.',
        ),
      },
      { kind: 'cta' },
    ],
  },

  {
    slug: 'pricing',
    group: 'product',
    title: t('Pricing', 'قیمت‌گذاری', 'Tarifs'),
    eyebrow: t('Plans', 'اشتراک‌ها', 'Offres'),
    description: t(
      'How PAX plans are designed: start with one module, add modules as you grow, with PAX Core always included. Prices will be announced at launch.',
      'اشتراک‌های PAX چگونه طراحی شده‌اند: با یک ماژول شروع کنید، با رشد خود ماژول بیفزایید و PAX Core همیشه همراه است. قیمت‌ها هنگام عرضه اعلام می‌شوند.',
      'Conception des offres PAX : commencez avec un module, ajoutez-en au fil de votre croissance, PAX Core toujours inclus. Tarifs annoncés au lancement.',
    ),
    lead: t(
      'Each plan combines a service level with the modules you choose. Prices are not published yet; they will be announced at launch.',
      'هر اشتراک ترکیبی از یک سطح خدمت و ماژول‌هایی است که انتخاب می‌کنید. قیمت‌ها هنوز منتشر نشده‌اند و هنگام عرضه اعلام می‌شوند.',
      'Chaque offre associe un niveau de service et les modules que vous choisissez. Les tarifs ne sont pas encore publiés ; ils seront annoncés au lancement.',
    ),
    blocks: [
      { kind: 'plans', title: t('Plans in preparation', 'اشتراک‌ها در دست آماده‌سازی', 'Offres en préparation') },
      {
        kind: 'faq',
        title: t('Pricing questions', 'پرسش‌های قیمت‌گذاری', 'Questions sur les tarifs'),
        items: [
          {
            q: t('How much will PAX cost?', 'هزینه‌ی PAX چقدر خواهد بود؟', 'Combien coûtera PAX ?'),
            a: t(
              'Prices will be announced at launch. They will depend on the plan and the modules chosen; users and active projects are plan limits rather than the main basis of the price.',
              'قیمت‌ها هنگام عرضه اعلام می‌شوند و به سطح اشتراک و ماژول‌های انتخاب‌شده بستگی دارند؛ تعداد کاربران و پروژه‌های فعال محدودیت‌های هر سطح‌اند، نه مبنای اصلی قیمت.',
              'Les tarifs seront annoncés au lancement. Ils dépendront de l’offre et des modules choisis ; les utilisateurs et les projets actifs sont des limites de l’offre plutôt que la base principale du prix.',
            ),
          },
          {
            q: t('Can we start small?', 'می‌توانیم کوچک شروع کنیم؟', 'Peut-on commencer petit ?'),
            a: t(
              'Yes. PAX is designed so you can start with one module, add modules when you need them and move to a higher plan at any time.',
              'بله. PAX طوری طراحی شده که با یک ماژول شروع کنید، هر زمان لازم شد ماژول بیفزایید و در هر زمان به سطح بالاتر بروید.',
              'Oui. PAX est conçu pour commencer avec un module, en ajouter au besoin et passer à une offre supérieure à tout moment.',
            ),
          },
          {
            q: t('What is included in every plan?', 'چه چیزی در هر اشتراک هست؟', 'Qu’inclut chaque offre ?'),
            a: t(
              'PAX Core and the shared services, including workflow and approvals, documents, notifications, reporting and audit.',
              'PAX Core و سرویس‌های مشترک، از جمله گردش کار و تأیید، اسناد، اعلان‌ها، گزارش‌گیری و ممیزی.',
              'PAX Core et les services partagés, dont les workflows et validations, les documents, les notifications, le reporting et l’audit.',
            ),
          },
          {
            q: t('Can we buy online or start a trial?', 'امکان خرید آنلاین یا دوره‌ی آزمایشی هست؟', 'Peut-on acheter en ligne ou faire un essai ?'),
            a: t(
              'Not at this stage. PAX is not released, so there is no online purchase and no trial. You can request a demo or join early access.',
              'در این مرحله خیر. PAX هنوز عرضه نشده است؛ بنابراین خرید آنلاین و دوره‌ی آزمایشی وجود ندارد. می‌توانید درخواست دمو بدهید یا به دسترسی زودهنگام بپیوندید.',
              'Pas à ce stade. PAX n’est pas encore commercialisé : il n’y a ni achat en ligne ni essai. Vous pouvez demander une démo ou rejoindre l’accès anticipé.',
            ),
          },
          {
            q: t('What happens to our data if we remove a module?', 'اگر ماژولی را کنار بگذاریم، داده‌ها چه می‌شوند؟', 'Que deviennent nos données si nous retirons un module ?'),
            a: t(
              'Nothing is deleted. The module’s data becomes read-only, then hidden, and remains exportable; switching the module back on restores it.',
              'هیچ داده‌ای حذف نمی‌شود. داده‌ی ماژول نخست فقط‌خواندنی و سپس پنهان می‌شود و قابل خروجی‌گرفتن می‌ماند؛ با فعال‌کردن دوباره‌ی ماژول، داده بازمی‌گردد.',
              'Rien n’est supprimé. Les données du module passent en lecture seule, puis sont masquées, et restent exportables ; réactiver le module les rétablit.',
            ),
          },
          {
            q: t('What is early access?', 'دسترسی زودهنگام چیست؟', 'Qu’est-ce que l’accès anticipé ?'),
            a: t(
              'A programme in which selected companies use the first modules before general availability, starting with PAX Projects, on terms agreed individually.',
              'برنامه‌ای که در آن شرکت‌های منتخب پیش از عرضه‌ی عمومی از نخستین ماژول‌ها استفاده می‌کنند؛ نخستین آن‌ها PAX Projects است و شرایط با هر شرکت جداگانه توافق می‌شود.',
              'Un programme qui permet à des entreprises sélectionnées d’utiliser les premiers modules avant la disponibilité générale, à commencer par PAX Projects, selon des conditions convenues individuellement.',
            ),
          },
        ],
      },
      {
        kind: 'note',
        text: t(
          'Plan names and contents are provisional and may change before launch. No prices are published and nothing can be purchased yet.',
          'نام و محتوای اشتراک‌ها موقت است و ممکن است پیش از عرضه تغییر کند. هیچ قیمتی منتشر نشده و هنوز چیزی قابل خرید نیست.',
          'Les noms et contenus des offres sont provisoires et peuvent évoluer avant le lancement. Aucun tarif n’est publié et rien ne peut encore être acheté.',
        ),
      },
      { kind: 'cta' },
    ],
  },

  {
    slug: 'roadmap',
    group: 'product',
    title: t('Roadmap & status', 'نقشه‌ی راه و وضعیت', 'Feuille de route et état'),
    eyebrow: t('Honest status', 'وضعیت واقعی', 'Un état honnête'),
    description: t(
      'Where PAX stands today: the platform foundation and PAX Projects in development, every other module planned, and the steps to general availability.',
      'PAX امروز کجاست: پایه‌ی پلتفرم و PAX Projects در حال توسعه‌اند، بقیه‌ی ماژول‌ها برنامه‌ریزی‌شده‌اند، و گام‌هایی که به عرضه‌ی عمومی می‌رسند.',
      'Où en est PAX : le socle de la plateforme et PAX Projects en développement, les autres modules planifiés, et les étapes vers la disponibilité générale.',
    ),
    lead: t(
      'PAX is not released yet. This page shows the real status of every module and the order in which we plan to deliver them. We do not publish dates.',
      'PAX هنوز عرضه نشده است. این صفحه وضعیت واقعی هر ماژول و ترتیب برنامه‌ریزی‌شده‌ی عرضه را نشان می‌دهد. ما تاریخ منتشر نمی‌کنیم.',
      'PAX n’est pas encore commercialisé. Cette page montre l’état réel de chaque module et l’ordre de livraison prévu. Nous ne publions pas de dates.',
    ),
    blocks: [
      { kind: 'status', title: t('Status of every module', 'وضعیت هر ماژول', 'État de chaque module') },
      {
        kind: 'steps',
        title: t('The path to general availability', 'مسیر رسیدن به عرضه‌ی عمومی', 'Le chemin vers la disponibilité générale'),
        items: [
          {
            title: t('Platform foundation', 'پایه‌ی پلتفرم', 'Socle de la plateforme'),
            text: t(
              'PAX Core, tenant isolation, permissions, the workflow engine and the shared services. In development now.',
              'PAX Core، جداسازی شرکت‌ها، مدل دسترسی، موتور گردش کار و سرویس‌های مشترک. هم‌اکنون در حال توسعه.',
              'PAX Core, isolation des locataires, droits, moteur de workflows et services partagés. En développement.',
            ),
          },
          {
            title: t('First modules', 'نخستین ماژول‌ها', 'Premiers modules'),
            text: t(
              'Projects, site, engineering, procurement, finance, HR, HSE and quality and more are in development on the same foundation; the remaining modules follow one by one.',
              'پروژه‌ها، کارگاه، مهندسی، خرید، مالی، منابع انسانی، ایمنی و کیفیت و چند ماژول دیگر روی همان پایه در حال توسعه‌اند؛ ماژول‌های باقی‌مانده یکی‌یکی می‌آیند.',
              'Projets, chantier, ingénierie, achats, finance, RH, HSE et qualité et d’autres sont en développement sur le même socle ; les modules restants suivront un à un.',
            ),
          },
          {
            title: t('Early access', 'دسترسی زودهنگام', 'Accès anticipé'),
            text: t(
              'Selected companies use the first modules in real work and help set priorities.',
              'شرکت‌های منتخب نخستین ماژول‌ها را در کار واقعی به کار می‌برند و در تعیین اولویت‌ها کمک می‌کنند.',
              'Des entreprises sélectionnées utilisent les premiers modules en conditions réelles et aident à fixer les priorités.',
            ),
          },
          {
            title: t('General availability', 'عرضه‌ی عمومی', 'Disponibilité générale'),
            text: t(
              'Modules open to all companies once they are complete, documented and supported; prices are announced at launch.',
              'ماژول‌ها پس از تکمیل، مستندسازی و آماده‌شدن پشتیبانی برای همه‌ی شرکت‌ها باز می‌شوند؛ قیمت‌ها هنگام عرضه اعلام می‌شوند.',
              'Les modules s’ouvrent à toutes les entreprises une fois complets, documentés et pris en charge ; les tarifs sont annoncés au lancement.',
            ),
          },
        ],
      },
      {
        kind: 'note',
        text: t(
          'Five statuses are used on this website. Available: customers can use it today (no module yet). Early access: open to selected companies. In development: being built now. Coming soon: next in line. Planned: designed and on the roadmap, not started.',
          'در این وب‌سایت پنج وضعیت به کار می‌رود. در دسترس: مشتری امروز می‌تواند از آن استفاده کند (هنوز هیچ ماژولی). دسترسی زودهنگام: برای شرکت‌های منتخب باز است. در حال توسعه: هم‌اکنون در حال ساخت است. به‌زودی: نوبت بعدی. برنامه‌ریزی‌شده: طراحی‌شده و در نقشه‌ی راه، ولی ساخت آن آغاز نشده است.',
          'Ce site utilise cinq états. Disponible : utilisable dès aujourd’hui (aucun module pour l’instant). Accès anticipé : ouvert à des entreprises sélectionnées. En développement : en cours de construction. Bientôt : le prochain en file. Planifié : conçu et prévu, pas encore commencé.',
        ),
      },
      { kind: 'cta' },
    ],
  },

  /* ───────────────────────────── company ───────────────────────────── */
  {
    slug: 'demo',
    group: 'company',
    title: t('Request a Demo', 'درخواست دمو', 'Demander une démo'),
    description: t(
      'Request a guided walkthrough of the PAX design: modules, connected flows and roadmap. An interactive demo with synthetic data is planned for later.',
      'درخواست یک معرفی راهنمایی‌شده از طراحی PAX: ماژول‌ها، جریان‌های متصل و نقشه‌ی راه. دموی تعاملی با داده‌ی ساختگی برای آینده برنامه‌ریزی شده است.',
      'Demandez une présentation guidée de la conception de PAX : modules, flux connectés et feuille de route. Une démo interactive sur données fictives est planifiée.',
    ),
    lead: t(
      'PAX is in development, so a demo today is a guided walkthrough of the design, focused on the modules that matter to you.',
      'PAX در حال توسعه است؛ بنابراین دموی امروز یک معرفی راهنمایی‌شده از طراحی است که بر ماژول‌های مورد نیاز شما تمرکز دارد.',
      'PAX étant en développement, une démo consiste aujourd’hui en une présentation guidée de la conception, centrée sur les modules qui vous intéressent.',
    ),
    blocks: [
      {
        kind: 'cards',
        title: t('What a walkthrough covers', 'معرفی چه چیزهایی را دربر می‌گیرد', 'Contenu de la présentation'),
        cols: 3,
        items: [
          {
            title: t('Your modules', 'ماژول‌های شما', 'Vos modules'),
            text: t('The design of the modules you select, screen by screen.', 'طراحی ماژول‌هایی که انتخاب می‌کنید، صفحه به صفحه.', 'La conception des modules choisis, écran par écran.'),
          },
          {
            title: t('Connected flows', 'جریان‌های متصل', 'Flux connectés'),
            text: t(
              'How approved work moves between modules, and what happens when a module is not used.',
              'کار تأییدشده چگونه میان ماژول‌ها جابه‌جا می‌شود و وقتی ماژولی استفاده نشود چه رخ می‌دهد.',
              'Comment le travail validé circule entre modules, et ce qui se passe quand un module n’est pas utilisé.',
            ),
          },
          {
            title: t('Status and roadmap', 'وضعیت و نقشه‌ی راه', 'État et feuille de route'),
            text: t(
              'What is in development, what is planned, and how early access will work.',
              'چه چیزی در حال توسعه و چه چیزی برنامه‌ریزی‌شده است و دسترسی زودهنگام چگونه کار خواهد کرد.',
              'Ce qui est en développement, ce qui est planifié, et le fonctionnement prévu de l’accès anticipé.',
            ),
          },
        ],
      },
      { kind: 'form', form: 'demo' },
      {
        kind: 'note',
        text: t(
          'No interactive demo exists yet. A guided walkthrough of the design can be requested once this form opens, before launch. An interactive demo with synthetic data only is planned.',
          'هنوز دموی تعاملی وجود ندارد. پس از فعال‌شدن این فرم، پیش از عرضه، می‌توان معرفی راهنمایی‌شده‌ی طراحی را درخواست کرد. دموی تعاملی فقط با داده‌ی ساختگی برنامه‌ریزی شده است.',
          'Aucune démo interactive n’existe encore. Une présentation guidée de la conception pourra être demandée dès l’ouverture de ce formulaire, avant le lancement. Une démo interactive, sur données fictives uniquement, est planifiée.',
        ),
      },
    ],
  },

  {
    slug: 'early-access',
    group: 'company',
    title: t('Join Early Access', 'پیوستن به دسترسی زودهنگام', 'Rejoindre l’accès anticipé'),
    description: t(
      'What PAX early access means: selected companies use the first modules before general availability, starting with PAX Projects, and help shape them.',
      'دسترسی زودهنگام PAX یعنی چه: شرکت‌های منتخب پیش از عرضه‌ی عمومی از نخستین ماژول‌ها، با آغاز از PAX Projects، استفاده می‌کنند و در شکل‌دادن به آن‌ها سهیم‌اند.',
      'Ce que signifie l’accès anticipé PAX : des entreprises sélectionnées utilisent les premiers modules avant leur sortie, à commencer par PAX Projects.',
    ),
    lead: t(
      'Early access is for companies that want to use PAX before general availability and influence what it becomes. It has not opened yet.',
      'دسترسی زودهنگام برای شرکت‌هایی است که می‌خواهند پیش از عرضه‌ی عمومی از PAX استفاده کنند و بر آینده‌ی آن اثر بگذارند. این برنامه هنوز آغاز نشده است.',
      'L’accès anticipé s’adresse aux entreprises qui veulent utiliser PAX avant sa disponibilité générale et influencer son évolution. Il n’est pas encore ouvert.',
    ),
    blocks: [
      {
        kind: 'cards',
        title: t('What early access means', 'دسترسی زودهنگام یعنی چه', 'Ce que signifie l’accès anticipé'),
        cols: 2,
        items: [
          {
            icon: 'project-controls',
            title: t('The first modules, first', 'نخستین ماژول‌ها، زودتر از همه', 'Les premiers modules, en premier'),
            text: t(
              'Use modules as they become ready, starting with PAX Projects, with PAX Core included.',
              'از ماژول‌ها هم‌زمان با آماده‌شدنشان استفاده کنید، با آغاز از PAX Projects و همراه با PAX Core.',
              'Utilisez les modules dès qu’ils sont prêts, à commencer par PAX Projects, avec PAX Core inclus.',
            ),
          },
          {
            icon: 'correspondence',
            title: t('A direct line to the product team', 'ارتباط مستقیم با تیم محصول', 'Un lien direct avec l’équipe produit'),
            text: t(
              'Regular conversations with the people designing and building PAX.',
              'گفت‌وگوی منظم با کسانی که PAX را طراحی می‌کنند و می‌سازند.',
              'Des échanges réguliers avec ceux qui conçoivent et construisent PAX.',
            ),
          },
          {
            icon: 'workflow',
            title: t('Your priorities count', 'اولویت‌های شما اهمیت دارد', 'Vos priorités comptent'),
            text: t(
              'Feedback from early-access companies shapes the order and detail of what comes next.',
              'بازخورد شرکت‌های دسترسی زودهنگام ترتیب و جزئیات گام‌های بعدی را شکل می‌دهد.',
              'Les retours des entreprises en accès anticipé orientent l’ordre et le détail des étapes suivantes.',
            ),
          },
          {
            icon: 'hse-quality',
            title: t('Realistic expectations', 'انتظار واقع‌بینانه', 'Des attentes réalistes'),
            text: t(
              'Early modules are incomplete and will change. Scope, support and terms are agreed with each company before anything starts.',
              'ماژول‌های اولیه کامل نیستند و تغییر خواهند کرد. دامنه، پشتیبانی و شرایط پیش از هر کاری با هر شرکت توافق می‌شود.',
              'Les premiers modules sont incomplets et vont évoluer. Le périmètre, l’accompagnement et les conditions sont convenus avec chaque entreprise avant tout démarrage.',
            ),
          },
        ],
      },
      { kind: 'form', form: 'early-access' },
      {
        kind: 'note',
        text: t(
          'Early access has not opened yet and this form is not active. When it opens, registering interest will not create an account; we will contact selected companies when the first modules are ready.',
          'دسترسی زودهنگام هنوز آغاز نشده و این فرم فعال نیست. پس از آغاز، ثبت علاقه حساب کاربری نمی‌سازد؛ وقتی نخستین ماژول‌ها آماده شوند، با شرکت‌های منتخب تماس می‌گیریم.',
          'L’accès anticipé n’est pas encore ouvert et ce formulaire n’est pas actif. Une fois ouvert, manifester son intérêt ne créera pas de compte ; nous contacterons les entreprises sélectionnées lorsque les premiers modules seront prêts.',
        ),
      },
    ],
  },

  {
    slug: 'contact',
    group: 'company',
    title: t('Contact', 'تماس', 'Contact'),
    description: t(
      'Contact the PAX team about the platform, modules, early access or partnerships. Contact details will be published by the company before launch.',
      'برای پرسش درباره‌ی پلتفرم، ماژول‌ها، دسترسی زودهنگام یا همکاری با تیم PAX تماس بگیرید. اطلاعات تماس پیش از عرضه از سوی شرکت منتشر خواهد شد.',
      'Contactez l’équipe PAX au sujet de la plateforme, des modules, de l’accès anticipé ou d’un partenariat. Les coordonnées seront publiées avant le lancement.',
    ),
    lead: t(
      'For questions about the platform, a module, early access or a partnership. Contact details and an active form will be available before launch.',
      'برای پرسش درباره‌ی پلتفرم، یک ماژول، دسترسی زودهنگام یا همکاری. اطلاعات تماس و فرم فعال پیش از عرضه در دسترس قرار می‌گیرند.',
      'Pour toute question sur la plateforme, un module, l’accès anticipé ou un partenariat. Les coordonnées et un formulaire actif seront disponibles avant le lancement.',
    ),
    blocks: [
      { kind: 'form', form: 'contact' },
      {
        kind: 'table',
        title: t('Contact details', 'اطلاعات تماس', 'Coordonnées'),
        head: [t('Channel', 'راه ارتباط', 'Canal'), t('Details', 'جزئیات', 'Détails')],
        rows: [
          [t('Email', 'ایمیل', 'E-mail'), OWNER],
          [t('Postal address', 'نشانی پستی', 'Adresse postale'), OWNER],
          [t('Phone', 'تلفن', 'Téléphone'), OWNER],
        ],
      },
      {
        kind: 'note',
        text: t(
          'Contact details will be published by the company before launch. Until then this form is not active and no message can be sent from this website.',
          'اطلاعات تماس پیش از عرضه از سوی شرکت منتشر می‌شود. تا آن زمان این فرم فعال نیست و از این وب‌سایت نمی‌توان پیامی فرستاد.',
          'Les coordonnées seront publiées par la société avant le lancement. D’ici là, ce formulaire n’est pas actif et aucun message ne peut être envoyé depuis ce site.',
        ),
      },
    ],
  },

  {
    slug: 'about',
    group: 'company',
    title: t('About PAX', 'درباره‌ی PAX', 'À propos de PAX'),
    eyebrow: t('From Strategy to Execution.', 'از راهبرد تا اجرا.', 'De la stratégie à l’exécution.'),
    description: t(
      'PAX, Platform for Administration & eXecution: an independent, modular and multilingual business platform built for many industries, from strategy to execution.',
      'PAX، پلتفرمی برای اداره و اجرا: برندی مستقل و پلتفرم کسب‌وکاری ماژولار و چندزبانه برای صنایع گوناگون که سازمان را از راهبرد تا اجرا همراهی می‌کند.',
      'PAX, Platform for Administration & eXecution : une plateforme de gestion indépendante, modulaire et multilingue, conçue pour de nombreux secteurs.',
    ),
    lead: t(
      'PAX connects how a company is administered with how its work is executed, in one modular platform.',
      'PAX شیوه‌ی اداره‌ی شرکت را با شیوه‌ی اجرای کارهایش در یک پلتفرم ماژولار پیوند می‌دهد.',
      'PAX relie la manière dont une entreprise est administrée et celle dont son travail est exécuté, dans une seule plateforme modulaire.',
    ),
    blocks: [
      {
        kind: 'prose',
        title: t('Mission', 'مأموریت', 'Mission'),
        paragraphs: [
          t(
            '“From Strategy to Execution.” Decisions taken at the top should reach daily work without being retyped, and the results of daily work should reach decision-makers without being rebuilt in spreadsheets.',
            '«از راهبرد تا اجرا.» تصمیم‌های بالای سازمان باید بدون ثبت دوباره به کار روزانه برسند و نتیجه‌ی کار روزانه باید بدون بازسازی در صفحه‌گسترده به تصمیم‌گیرندگان برسد.',
            '« De la stratégie à l’exécution. » Les décisions prises au sommet doivent atteindre le travail quotidien sans ressaisie, et les résultats du terrain doivent remonter aux décideurs sans être reconstitués dans des tableurs.',
          ),
        ],
      },
      {
        kind: 'prose',
        title: t('The name', 'نام', 'Le nom'),
        paragraphs: [
          t(
            'PAX stands for Platform for Administration & eXecution: the administration of a company (finance, people, procurement, governance) and the execution of its work (projects, sites, engineering, contracts) on one foundation.',
            'PAX کوتاه‌شده‌ی Platform for Administration & eXecution است، یعنی پلتفرمی برای اداره و اجرا: اداره‌ی شرکت (مالی، نیروی انسانی، خرید و راهبری) و اجرای کار آن (پروژه، کارگاه، مهندسی و قرارداد) روی یک پایه‌ی مشترک.',
            'PAX signifie Platform for Administration & eXecution : l’administration de l’entreprise (finance, personnes, achats, gouvernance) et l’exécution de son travail (projets, chantiers, ingénierie, contrats) sur un même socle.',
          ),
        ],
      },
      {
        kind: 'cards',
        title: t('Principles', 'اصول', 'Principes'),
        cols: 4,
        items: [
          {
            icon: 'core',
            title: t('Modular', 'ماژولار', 'Modulaire'),
            text: t(
              'Every module can be used alone; connections add value but are never required.',
              'هر ماژول به‌تنهایی قابل استفاده است؛ اتصال‌ها ارزش می‌افزایند ولی هرگز الزامی نیستند.',
              'Chaque module s’utilise seul ; les connexions apportent de la valeur sans jamais être obligatoires.',
            ),
          },
          {
            icon: 'reporting',
            title: t('Honest status', 'وضعیت صادقانه', 'Un état honnête'),
            text: t(
              'We say what is in development and what is planned. Nothing is described as available before it is.',
              'می‌گوییم چه چیزی در حال توسعه و چه چیزی برنامه‌ریزی‌شده است. هیچ چیز پیش از آماده‌شدن «در دسترس» معرفی نمی‌شود.',
              'Nous disons ce qui est en développement et ce qui est planifié. Rien n’est présenté comme disponible avant de l’être.',
            ),
          },
          {
            icon: 'languages',
            title: t('Multilingual by design', 'چندزبانه از پایه', 'Multilingue par conception'),
            text: t(
              'Persian, English and French as equals, right-to-left and left-to-right, with both calendars.',
              'فارسی، انگلیسی و فرانسوی هم‌ارز، راست‌به‌چپ و چپ‌به‌راست، با هر دو تقویم.',
              'Persan, anglais et français à égalité, de droite à gauche et de gauche à droite, avec les deux calendriers.',
            ),
          },
          {
            icon: 'company-management',
            title: t('Built for many industries', 'برای صنایع گوناگون', 'Pour de nombreux secteurs'),
            text: t(
              'Horizontal modules work with or without projects, in engineering, industry, energy or services.',
              'ماژول‌های افقی با پروژه یا بدون آن، در مهندسی، صنعت، انرژی یا خدمات کار می‌کنند.',
              'Les modules transverses fonctionnent avec ou sans projets, dans l’ingénierie, l’industrie, l’énergie ou les services.',
            ),
          },
        ],
      },
      {
        kind: 'note',
        text: t(
          'PAX is an independent product brand. It is not released yet; see the roadmap for the status of each module.',
          'PAX یک برند محصول مستقل است و هنوز عرضه نشده است؛ وضعیت هر ماژول را در نقشه‌ی راه ببینید.',
          'PAX est une marque de produit indépendante. Il n’est pas encore commercialisé ; consultez la feuille de route pour l’état de chaque module.',
        ),
      },
      { kind: 'cta' },
    ],
  },

  /* ───────────────────────────── resources ───────────────────────────── */
  {
    slug: 'security',
    group: 'resources',
    title: t('Security & data protection', 'امنیت و حفاظت از داده', 'Sécurité et protection des données'),
    eyebrow: t('Designed in from the start', 'از آغاز در طراحی', 'Intégrée dès la conception'),
    description: t(
      'How PAX is designed to protect data: tenant isolation, least privilege, audit trail, sensitive data protection and backups, with the status of each control.',
      'PAX چگونه برای حفاظت از داده طراحی شده است: جداسازی شرکت‌ها، کمترین دسترسی، ردپای ممیزی، حفاظت از داده‌ی حساس و پشتیبان‌گیری، همراه با وضعیت واقعی هر کنترل.',
      'Comment PAX est conçu pour protéger les données : isolation, moindre privilège, piste d’audit, données sensibles et sauvegardes, avec l’état de chaque mesure.',
    ),
    lead: t(
      'Security is part of the design of every module, not an add-on. This page describes that design and says plainly what is designed, in development or planned.',
      'امنیت بخشی از طراحی هر ماژول است، نه افزوده‌ای بعدی. این صفحه آن طراحی را شرح می‌دهد و صریح می‌گوید چه چیزی طراحی‌شده، در حال توسعه یا برنامه‌ریزی‌شده است.',
      'La sécurité fait partie de la conception de chaque module, ce n’est pas une option. Cette page décrit cette conception et indique clairement ce qui est conçu, en développement ou planifié.',
    ),
    blocks: [
      {
        kind: 'cards',
        title: t('Principles', 'اصول', 'Principes'),
        cols: 3,
        items: [
          {
            icon: 'security',
            title: t('Security by design', 'امنیت از مرحله‌ی طراحی', 'Sécurité dès la conception'),
            text: t(
              'Threats are modelled before code is written, and every module follows the same security baseline and automated tests.',
              'تهدیدها پیش از نوشتن کد مدل‌سازی می‌شوند و همه‌ی ماژول‌ها از خط پایه‌ی امنیتی و آزمون‌های خودکار یکسان پیروی می‌کنند.',
              'Les menaces sont modélisées avant d’écrire le code, et chaque module suit le même socle de sécurité et les mêmes tests automatisés.',
            ),
          },
          {
            icon: 'security',
            title: t('Least privilege', 'کمترین دسترسی لازم', 'Moindre privilège'),
            text: t(
              'Access is denied by default. Users, services and database accounts receive only what their task needs.',
              'دسترسی به‌طور پیش‌فرض بسته است. کاربران، سرویس‌ها و حساب‌های پایگاه داده فقط همان دسترسی را می‌گیرند که کارشان لازم دارد.',
              'L’accès est refusé par défaut. Utilisateurs, services et comptes de base de données ne reçoivent que ce que leur tâche exige.',
            ),
          },
          {
            icon: 'core',
            title: t('Tenant isolation by design', 'جداسازی شرکت‌ها در طراحی', 'Isolation des locataires par conception'),
            text: t(
              'Each company’s data is separated in three independent layers: session, scoped data access and database checks.',
              'داده‌ی هر شرکت در سه لایه‌ی مستقل جدا می‌ماند: نشست، دسترسی محدودشده به داده و کنترل در پایگاه داده.',
              'Les données de chaque entreprise sont séparées en trois couches indépendantes : session, accès cloisonné aux données et contrôles en base.',
            ),
          },
          {
            icon: 'reporting',
            title: t('Audit trail', 'ردپای ممیزی', 'Piste d’audit'),
            text: t(
              'Sign-ins, changes, decisions and support access are recorded, kept apart from business data and visible to the company’s administrators.',
              'ورودها، تغییرات، تصمیم‌ها و دسترسی‌های پشتیبانی ثبت می‌شوند، جدا از داده‌ی تجاری نگهداری می‌شوند و مدیران شرکت آن‌ها را می‌بینند.',
              'Connexions, modifications, décisions et accès du support sont tracés, conservés à part des données métier et visibles des administrateurs de l’entreprise.',
            ),
          },
          {
            icon: 'hr',
            title: t('Sensitive data protection', 'حفاظت از داده‌ی حساس', 'Protection des données sensibles'),
            text: t(
              'Salaries, identity numbers, bank details and health information from incidents are masked by default and shown only with an explicit permission.',
              'حقوق، شماره‌های هویتی، اطلاعات بانکی و اطلاعات سلامت در گزارش رویدادها به‌طور پیش‌فرض پوشیده‌اند و فقط با مجوز صریح نمایش داده می‌شوند.',
              'Salaires, numéros d’identité, coordonnées bancaires et informations de santé liées aux incidents sont masqués par défaut et affichés seulement avec un droit explicite.',
            ),
          },
          {
            icon: 'core',
            title: t('Backups', 'پشتیبان‌گیری', 'Sauvegardes'),
            text: t(
              'Our own regular backups of every environment, with the restore of a single company designed in; the hosting provider’s backups are only an extra layer.',
              'پشتیبان‌گیری منظم خودمان از همه‌ی محیط‌ها، با امکان بازیابی داده‌ی یک شرکت به‌تنهایی در طراحی؛ پشتیبان شرکت میزبان فقط لایه‌ای اضافه است.',
              'Nos propres sauvegardes régulières de chaque environnement, avec la restauration d’une seule entreprise prévue dès la conception ; celles de l’hébergeur ne sont qu’une couche supplémentaire.',
            ),
          },
        ],
      },
      {
        kind: 'table',
        title: t('Controls and their status', 'کنترل‌ها و وضعیت آن‌ها', 'Mesures et leur état'),
        lead: t(
          'No control is in production use yet. “Designed” means specified in the architecture; “In development” means being built now; “Planned” means not started.',
          'هیچ کنترلی هنوز در محیط عملیاتی به کار نرفته است. «طراحی‌شده» یعنی در معماری مشخص شده؛ «در حال توسعه» یعنی هم‌اکنون در حال ساخت؛ «برنامه‌ریزی‌شده» یعنی هنوز آغاز نشده است.',
          'Aucune mesure n’est encore utilisée en production. « Conçu » signifie spécifié dans l’architecture ; « En développement », en cours de construction ; « Planifié », pas encore commencé.',
        ),
        head: [t('Control', 'کنترل', 'Mesure'), t('Status', 'وضعیت', 'État')],
        rows: [
          [t('Tenant isolation in three layers', 'جداسازی شرکت‌ها در سه لایه', 'Isolation des locataires en trois couches'), DESIGNED_DEV],
          [t('Roles, scopes and separation of duties', 'نقش‌ها، محدوده‌ها و تفکیک وظایف', 'Rôles, périmètres et séparation des tâches'), DESIGNED_DEV],
          [t('Approval authority separate from permissions', 'سقف اختیار جدا از مجوزها', 'Pouvoir de validation distinct des droits'), DESIGNED_DEV],
          [t('Masking of sensitive data classes', 'پوشاندن دسته‌های داده‌ی حساس', 'Masquage des classes de données sensibles'), DESIGNED_DEV],
          [t('Audit trail', 'ردپای ممیزی', 'Piste d’audit'), DESIGNED],
          [t('Support access controlled by the customer', 'دسترسی پشتیبانی تحت کنترل مشتری', 'Accès du support contrôlé par le client'), DESIGNED],
          [t('Encrypted connections (HTTPS)', 'اتصال رمزنگاری‌شده (HTTPS)', 'Connexions chiffrées (HTTPS)'), DESIGNED],
          [t('Backups and single-company restore', 'پشتیبان‌گیری و بازیابی داده‌ی یک شرکت', 'Sauvegardes et restauration d’une seule entreprise'), DESIGNED],
          [t('Multi-factor sign-in', 'ورود چندعاملی', 'Authentification multifacteur'), PLANNED],
          [t('Field-level protection of sensitive data', 'حفاظت از داده‌ی حساس در سطح فیلد', 'Protection des données sensibles au niveau du champ'), PLANNED],
          [t('Single sign-on', 'ورود یکپارچه', 'Authentification unique'), PLANNED],
          [t('Data-subject export and deletion tools', 'ابزار خروجی‌گرفتن و حذف داده‌ی اشخاص', 'Outils d’export et d’effacement des données d’une personne'), PLANNED],
          [t('Hosting in France (EU)', 'میزبانی در فرانسه (اتحادیه‌ی اروپا)', 'Hébergement en France (UE)'), t('Planned for production', 'برنامه‌ریزی‌شده برای محیط عملیاتی', 'Planifié pour la production')],
        ],
      },
      {
        kind: 'prose',
        title: t('GDPR', 'GDPR', 'RGPD'),
        paragraphs: [
          t(
            'PAX is designed for the GDPR. For the data a company stores in PAX, the customer is the controller and PAX acts as processor. For user accounts, billing and this website, PAX is the controller.',
            'PAX با در نظر گرفتن GDPR طراحی شده است. برای داده‌هایی که هر شرکت در PAX نگه می‌دارد، مشتری کنترل‌کننده و PAX پردازشگر است. برای حساب‌های کاربری، صورتحساب و همین وب‌سایت، PAX کنترل‌کننده است.',
            'PAX est conçu pour le RGPD. Pour les données qu’une entreprise enregistre dans PAX, le client est responsable du traitement et PAX agit comme sous-traitant. Pour les comptes utilisateurs, la facturation et ce site, PAX est responsable du traitement.',
          ),
          t(
            'A data processing agreement and the list of sub-processors will be provided before the first customer in the European Union. Tools for administrators to export or delete one person’s data are planned.',
            'قرارداد پردازش داده و فهرست پردازشگران فرعی پیش از نخستین مشتری در اتحادیه‌ی اروپا ارائه می‌شود. ابزارهایی برای اینکه مدیران شرکت داده‌ی یک شخص را خروجی بگیرند یا حذف کنند، برنامه‌ریزی شده است.',
            'Un accord de traitement des données et la liste des sous-traitants ultérieurs seront fournis avant le premier client dans l’Union européenne. Des outils permettant aux administrateurs d’exporter ou d’effacer les données d’une personne sont planifiés.',
          ),
          t(
            'PAX holds no certification and makes no compliance claim at this stage.',
            'PAX در این مرحله هیچ گواهی‌نامه‌ای ندارد و هیچ ادعای انطباقی مطرح نمی‌کند.',
            'PAX ne détient à ce stade aucune certification et ne revendique aucune conformité.',
          ),
        ],
      },
      {
        kind: 'note',
        text: t(
          'This page describes the design. Statuses are updated as controls are built and verified.',
          'این صفحه طراحی را شرح می‌دهد. وضعیت‌ها با ساخته‌شدن و آزمودن هر کنترل به‌روز می‌شوند.',
          'Cette page décrit la conception. Les états sont mis à jour à mesure que les mesures sont construites et vérifiées.',
        ),
      },
      { kind: 'cta' },
    ],
  },

  {
    slug: 'help',
    group: 'resources',
    title: t('Help centre', 'مرکز راهنما', 'Centre d’aide'),
    description: t(
      'The PAX help centre opens with early access. Until then, find answers to common questions about status, early access, demos, languages and pricing here.',
      'مرکز راهنمای PAX همراه با دسترسی زودهنگام باز می‌شود. تا آن زمان، پاسخ پرسش‌های رایج درباره‌ی وضعیت، دسترسی زودهنگام، دمو و قیمت را اینجا ببینید.',
      'Le centre d’aide PAX ouvrira avec l’accès anticipé. D’ici là, retrouvez ici les réponses aux questions courantes sur l’état, l’accès anticipé et les tarifs.',
    ),
    lead: t(
      'The help centre will open with early access, with guides written for each module as it becomes usable.',
      'مرکز راهنما همراه با دسترسی زودهنگام باز می‌شود، با راهنماهایی برای هر ماژول هم‌زمان با قابل‌استفاده‌شدن آن.',
      'Le centre d’aide ouvrira avec l’accès anticipé, avec des guides rédigés pour chaque module dès qu’il devient utilisable.',
    ),
    blocks: [
      {
        kind: 'faq',
        title: t('Common questions', 'پرسش‌های رایج', 'Questions fréquentes'),
        items: [
          {
            q: t('Can I use PAX today?', 'امروز می‌توانم از PAX استفاده کنم؟', 'Puis-je utiliser PAX aujourd’hui ?'),
            a: t(
              'Not yet. PAX is in development and no module is available. See the roadmap for the status of each module.',
              'هنوز نه. PAX در حال توسعه است و هیچ ماژولی در دسترس نیست. وضعیت هر ماژول را در نقشه‌ی راه ببینید.',
              'Pas encore. PAX est en développement et aucun module n’est disponible. Consultez la feuille de route pour l’état de chaque module.',
            ),
          },
          {
            q: t('Which module comes first?', 'نخستین ماژول کدام است؟', 'Quel module arrive en premier ?'),
            a: t(
              'PAX Projects, built together with the platform foundation.',
              'PAX Projects، که همراه با پایه‌ی پلتفرم ساخته می‌شود.',
              'PAX Projects, construit en même temps que le socle de la plateforme.',
            ),
          },
          {
            q: t('How do I join early access?', 'چگونه به دسترسی زودهنگام بپیوندم؟', 'Comment rejoindre l’accès anticipé ?'),
            a: t(
              'Early access has not opened yet. The Join Early Access page explains what it will involve; its form will open before launch.',
              'دسترسی زودهنگام هنوز آغاز نشده است. صفحه‌ی «پیوستن به دسترسی زودهنگام» توضیح می‌دهد که این برنامه چه خواهد بود؛ فرم آن پیش از عرضه فعال می‌شود.',
              'L’accès anticipé n’est pas encore ouvert. La page « Rejoindre l’accès anticipé » explique ce qu’il recouvrira ; son formulaire ouvrira avant le lancement.',
            ),
          },
          {
            q: t('Is there a demo?', 'دمو وجود دارد؟', 'Existe-t-il une démo ?'),
            a: t(
              'No interactive demo exists yet. A guided walkthrough of the design can be requested; an interactive demo with synthetic data is planned.',
              'هنوز دموی تعاملی وجود ندارد. می‌توان معرفی راهنمایی‌شده‌ی طراحی را درخواست کرد؛ دموی تعاملی با داده‌ی ساختگی برنامه‌ریزی شده است.',
              'Aucune démo interactive n’existe encore. Une présentation guidée de la conception peut être demandée ; une démo interactive sur données fictives est planifiée.',
            ),
          },
          {
            q: t('Which languages will PAX support?', 'PAX از چه زبان‌هایی پشتیبانی خواهد کرد؟', 'Quelles langues PAX prendra-t-il en charge ?'),
            a: t(
              'Persian, English and French, with right-to-left and left-to-right layouts and Solar Hijri and Gregorian calendars.',
              'فارسی، انگلیسی و فرانسوی، با چیدمان راست‌به‌چپ و چپ‌به‌راست و تقویم هجری خورشیدی و میلادی.',
              'Le persan, l’anglais et le français, avec des mises en page de droite à gauche et de gauche à droite et les calendriers hégirien solaire et grégorien.',
            ),
          },
          {
            q: t('How much does PAX cost?', 'هزینه‌ی PAX چقدر است؟', 'Combien coûte PAX ?'),
            a: t('Prices will be announced at launch.', 'قیمت‌ها هنگام عرضه اعلام می‌شوند.', 'Les tarifs seront annoncés au lancement.'),
          },
        ],
      },
      { kind: 'cta' },
    ],
  },

  {
    slug: 'docs',
    group: 'resources',
    title: t('Documentation', 'مستندات', 'Documentation'),
    description: t(
      'PAX documentation will be published with the first available modules: user guides, administrator guides, API reference and release notes.',
      'مستندات PAX همراه با نخستین ماژول‌های در دسترس منتشر می‌شود: راهنمای کاربر، راهنمای مدیر سامانه، مرجع API و یادداشت‌های انتشار هر نسخه.',
      'La documentation PAX sera publiée avec les premiers modules disponibles : guides utilisateur et administrateur, référence de l’API et notes de version.',
    ),
    lead: t(
      'Documentation is written alongside each module and published when the module becomes available. None is published yet.',
      'مستندات هر ماژول هم‌زمان با ساخت آن نوشته و هنگام در دسترس قرار گرفتن ماژول منتشر می‌شود. هنوز چیزی منتشر نشده است.',
      'La documentation est rédigée en même temps que chaque module et publiée lorsqu’il devient disponible. Rien n’est encore publié.',
    ),
    blocks: [
      {
        kind: 'rows',
        title: t('Planned documentation sets', 'مجموعه‌های مستندات برنامه‌ریزی‌شده', 'Ensembles de documentation prévus'),
        items: [
          {
            status: 'planned',
            title: t('User guides', 'راهنمای کاربر', 'Guides utilisateur'),
            text: t('Task-based guides for each module, in Persian, English and French.', 'راهنماهای کارمحور برای هر ماژول، به فارسی، انگلیسی و فرانسوی.', 'Des guides par tâche pour chaque module, en persan, anglais et français.'),
          },
          {
            status: 'planned',
            title: t('Administrator guides', 'راهنمای مدیر سامانه', 'Guides administrateur'),
            text: t(
              'Setting up the company, roles, scopes, approval routes and modules.',
              'راه‌اندازی شرکت، نقش‌ها، محدوده‌ها، مسیرهای تأیید و ماژول‌ها.',
              'Paramétrage de l’entreprise, des rôles, des périmètres, des circuits de validation et des modules.',
            ),
          },
          {
            status: 'planned',
            title: t('Security and data protection', 'امنیت و حفاظت از داده', 'Sécurité et protection des données'),
            text: t(
              'How the platform protects data, written for your IT and legal reviews.',
              'شیوه‌ی حفاظت پلتفرم از داده، برای بررسی تیم‌های فناوری اطلاعات و حقوقی شما.',
              'Comment la plateforme protège les données, pour les revues de vos équipes informatiques et juridiques.',
            ),
          },
          {
            status: 'planned',
            title: t('API reference', 'مرجع API', 'Référence de l’API'),
            text: t('Reference for the planned external API and webhooks.', 'مرجع API بیرونی و وب‌هوک‌های برنامه‌ریزی‌شده.', 'Référence de l’API externe et des webhooks planifiés.'),
          },
          {
            status: 'planned',
            title: t('Release notes', 'یادداشت‌های انتشار', 'Notes de version'),
            text: t('What changed in each release, module by module.', 'تغییرات هر نسخه، ماژول به ماژول.', 'Les changements de chaque version, module par module.'),
          },
        ],
      },
      {
        kind: 'note',
        text: t(
          'Documentation is published only for what exists. Until then, the module pages describe the design, not instructions for use.',
          'مستندات فقط برای آنچه وجود دارد منتشر می‌شود. تا آن زمان، صفحه‌های ماژول‌ها طراحی را شرح می‌دهند، نه دستور کار را.',
          'La documentation n’est publiée que pour ce qui existe. D’ici là, les pages des modules décrivent la conception, pas le mode d’emploi.',
        ),
      },
      { kind: 'cta' },
    ],
  },

  /* ───────────────────────────── legal ───────────────────────────── */
  {
    slug: 'privacy',
    group: 'legal',
    title: t('Privacy policy', 'سیاست حریم خصوصی', 'Politique de confidentialité'),
    description: t(
      'Draft privacy policy of the PAX website: no cookies, no analytics and no active forms; the hosting provider keeps technical server logs to run the service.',
      'پیش‌نویس سیاست حریم خصوصی وب‌سایت PAX: بدون کوکی، بدون ابزار تحلیل و بدون فرم فعال؛ شرکت میزبان برای اداره‌ی سرویس گزارش‌های فنی سرور را نگه می‌دارد.',
      'Projet de politique de confidentialité du site PAX : aucun cookie, aucune mesure d’audience, aucun formulaire actif ; l’hébergeur garde des journaux techniques.',
    ),
    lead: t(
      'This is a draft. It describes how this website handles personal data today and will be reviewed with legal counsel before launch.',
      'این متن پیش‌نویس است. شیوه‌ی کنونی رفتار این وب‌سایت با داده‌ی شخصی را شرح می‌دهد و پیش از عرضه با مشاور حقوقی بازبینی می‌شود.',
      'Ce texte est un projet. Il décrit le traitement actuel des données personnelles par ce site et sera revu avec un conseil juridique avant le lancement.',
    ),
    blocks: [
      {
        kind: 'prose',
        title: t('Controller', 'کنترل‌کننده‌ی داده', 'Responsable du traitement'),
        paragraphs: [
          t(
            'The controller of this website is [to be provided]. Address: [to be provided]. Contact for privacy questions: [to be provided].',
            'کنترل‌کننده‌ی داده‌ی این وب‌سایت: [ارائه خواهد شد]. نشانی: [ارائه خواهد شد]. راه تماس برای پرسش‌های حریم خصوصی: [ارائه خواهد شد].',
            'Le responsable du traitement de ce site est [à fournir]. Adresse : [à fournir]. Contact pour les questions de confidentialité : [à fournir].',
          ),
        ],
      },
      {
        kind: 'prose',
        title: t('What this website does not do', 'آنچه این وب‌سایت انجام نمی‌دهد', 'Ce que ce site ne fait pas'),
        paragraphs: [
          t(
            'This website sets no cookies and uses no analytics or tracking tools. Its forms are not active: nothing you type in them is sent or stored.',
            'این وب‌سایت هیچ کوکی‌ای نمی‌گذارد و از هیچ ابزار تحلیل یا ردیابی استفاده نمی‌کند. فرم‌های آن فعال نیستند: هر آنچه در آن‌ها بنویسید، نه فرستاده می‌شود و نه ذخیره.',
            'Ce site ne dépose aucun cookie et n’utilise aucun outil de mesure d’audience ou de suivi. Ses formulaires ne sont pas actifs : rien de ce que vous y saisissez n’est envoyé ni conservé.',
          ),
        ],
      },
      {
        kind: 'prose',
        title: t('Server logs', 'گزارش‌های سرور', 'Journaux du serveur'),
        paragraphs: [
          t(
            'As for any website, the hosting provider records technical server logs, such as IP address, date and time, page requested and browser type, to operate and secure the service. Retention period: [to be provided].',
            'مانند هر وب‌سایتی، شرکت میزبان برای اداره و ایمن‌سازی سرویس، گزارش‌های فنی سرور را ثبت می‌کند، مانند نشانی IP، تاریخ و ساعت، صفحه‌ی درخواست‌شده و نوع مرورگر. مدت نگهداری: [ارائه خواهد شد].',
            'Comme pour tout site, l’hébergeur enregistre des journaux techniques, tels que l’adresse IP, la date et l’heure, la page demandée et le type de navigateur, pour exploiter et sécuriser le service. Durée de conservation : [à fournir].',
          ),
        ],
      },
      {
        kind: 'prose',
        title: t('Your rights', 'حقوق شما', 'Vos droits'),
        paragraphs: [
          t(
            'Under the GDPR you may request access to, correction or deletion of your personal data, and lodge a complaint with a supervisory authority (in France, the CNIL). Contact: [to be provided].',
            'بر پایه‌ی GDPR می‌توانید دسترسی به داده‌ی شخصی خود، اصلاح یا حذف آن را درخواست کنید و نزد مرجع نظارتی (در فرانسه، CNIL) شکایت کنید. راه تماس: [ارائه خواهد شد].',
            'Conformément au RGPD, vous pouvez demander l’accès à vos données personnelles, leur rectification ou leur effacement, et introduire une réclamation auprès d’une autorité de contrôle (en France, la CNIL). Contact : [à fournir].',
          ),
        ],
      },
      {
        kind: 'prose',
        title: t('Changes to this policy', 'تغییر این سیاست', 'Modifications de cette politique'),
        paragraphs: [
          t(
            'Before forms or any other feature that processes personal data are switched on, this policy will be updated. The final text will be reviewed with legal counsel before launch.',
            'پیش از فعال‌شدن فرم‌ها یا هر امکان دیگری که داده‌ی شخصی را پردازش کند، این سیاست به‌روز می‌شود. متن نهایی پیش از عرضه با مشاور حقوقی بازبینی خواهد شد.',
            'Avant l’activation des formulaires ou de toute autre fonction traitant des données personnelles, cette politique sera mise à jour. Le texte définitif sera revu avec un conseil juridique avant le lancement.',
          ),
        ],
      },
      {
        kind: 'note',
        text: t(
          'Draft for review. Items marked [to be provided] will be completed by the owner.',
          'پیش‌نویس برای بازبینی. مواردی که با [ارائه خواهد شد] مشخص شده‌اند، توسط مالک تکمیل می‌شوند.',
          'Projet soumis à relecture. Les éléments marqués [à fournir] seront complétés par le propriétaire.',
        ),
      },
    ],
  },

  {
    slug: 'terms',
    group: 'legal',
    title: t('Terms of use', 'شرایط استفاده', 'Conditions d’utilisation'),
    description: t(
      'Draft terms of use of the PAX website: information about a product in development; no service is sold, and no account, purchase or contract is formed here.',
      'پیش‌نویس شرایط استفاده از وب‌سایت PAX: اطلاعات درباره‌ی محصولی در حال توسعه؛ هنوز خدمتی فروخته نمی‌شود و در این وب‌سایت حساب، خرید یا قراردادی شکل نمی‌گیرد.',
      'Projet de conditions d’utilisation du site PAX : informations sur un produit en développement ; aucun service vendu, aucun compte ni contrat conclu ici.',
    ),
    lead: t(
      'These draft terms apply to the use of this website only. They will be reviewed with legal counsel before launch.',
      'این پیش‌نویس فقط به استفاده از همین وب‌سایت مربوط است و پیش از عرضه با مشاور حقوقی بازبینی می‌شود.',
      'Ce projet de conditions s’applique uniquement à l’utilisation de ce site. Il sera revu avec un conseil juridique avant le lancement.',
    ),
    blocks: [
      {
        kind: 'rows',
        items: [
          {
            title: t('Purpose of the website', 'هدف وب‌سایت', 'Objet du site'),
            text: t(
              'This website presents PAX, a product in development, for information only. No service is sold, no account can be created and no contract is formed through it.',
              'این وب‌سایت PAX را، که محصولی در حال توسعه است، فقط برای اطلاع‌رسانی معرفی می‌کند. از راه آن هیچ خدمتی فروخته نمی‌شود، حسابی ساخته نمی‌شود و قراردادی شکل نمی‌گیرد.',
              'Ce site présente PAX, un produit en développement, à titre d’information uniquement. Aucun service n’y est vendu, aucun compte ne peut y être créé et aucun contrat n’y est conclu.',
            ),
          },
          {
            title: t('Information on this website', 'اطلاعات این وب‌سایت', 'Informations publiées'),
            text: t(
              'Descriptions reflect the current design and roadmap. Features, statuses, plans and names may change before launch and are not a commitment to deliver.',
              'توضیحات بازتاب طراحی و نقشه‌ی راه کنونی است. امکانات، وضعیت‌ها، اشتراک‌ها و نام‌ها ممکن است پیش از عرضه تغییر کنند و تعهدی برای ارائه به شمار نمی‌روند.',
              'Les descriptions reflètent la conception et la feuille de route actuelles. Fonctions, états, offres et noms peuvent évoluer avant le lancement et ne constituent pas un engagement de livraison.',
            ),
          },
          {
            title: t('Intellectual property', 'مالکیت فکری', 'Propriété intellectuelle'),
            text: t(
              'The content of this website, the PAX name and its visual identity are protected. Any reproduction requires prior written permission from the publisher.',
              'محتوای این وب‌سایت، نام PAX و هویت بصری آن محافظت می‌شوند. هرگونه بازنشر به اجازه‌ی کتبی پیشین ناشر نیاز دارد.',
              'Le contenu de ce site, le nom PAX et son identité visuelle sont protégés. Toute reproduction nécessite l’autorisation écrite préalable de l’éditeur.',
            ),
          },
          {
            title: t('Liability', 'مسئولیت', 'Responsabilité'),
            text: t(
              'The website is provided as is. Decisions should not be based on its content alone; contact us to confirm any information.',
              'وب‌سایت به همین صورت که هست ارائه می‌شود. تصمیم‌ها نباید فقط بر پایه‌ی محتوای آن گرفته شوند؛ برای تأیید هر اطلاعی با ما تماس بگیرید.',
              'Le site est fourni en l’état. Aucune décision ne devrait reposer sur son seul contenu ; contactez-nous pour confirmer toute information.',
            ),
          },
          {
            title: t('Applicable law', 'قانون حاکم', 'Droit applicable'),
            text: t(
              'Applicable law and competent courts: [to be provided].',
              'قانون حاکم و دادگاه صالح: [ارائه خواهد شد].',
              'Droit applicable et juridictions compétentes : [à fournir].',
            ),
          },
        ],
      },
      {
        kind: 'note',
        text: t(
          'Draft for review with legal counsel before launch.',
          'پیش‌نویس برای بازبینی با مشاور حقوقی پیش از عرضه.',
          'Projet à revoir avec un conseil juridique avant le lancement.',
        ),
      },
    ],
  },

  {
    slug: 'legal',
    group: 'legal',
    title: t('Legal notice', 'اطلاعات حقوقی', 'Mentions légales'),
    description: t(
      'Legal notice of the PAX website: publisher, legal form, registered address, registration and VAT numbers, publication director and hosting provider.',
      'اطلاعات حقوقی وب‌سایت PAX: ناشر، شکل حقوقی، نشانی ثبت‌شده، شماره‌ی ثبت و شماره‌ی مالیات بر ارزش افزوده، مدیر انتشار و شرکت میزبان وب‌سایت.',
      'Mentions légales du site PAX : éditeur, forme juridique, siège social, numéros RCS/SIREN et de TVA, directeur de la publication et hébergeur du site.',
    ),
    lead: t(
      'Information about the publisher and the host of this website. Items marked as placeholders will be completed by the owner before launch.',
      'اطلاعات ناشر و میزبان این وب‌سایت. مواردی که جای خالی دارند، پیش از عرضه توسط مالک تکمیل می‌شوند.',
      'Informations sur l’éditeur et l’hébergeur de ce site. Les éléments indiqués entre crochets seront complétés par le propriétaire avant le lancement.',
    ),
    blocks: [
      {
        kind: 'table',
        title: t('Publisher', 'ناشر', 'Éditeur'),
        head: [t('Item', 'مورد', 'Rubrique'), t('Details', 'جزئیات', 'Informations')],
        rows: [
          [t('Company name', 'نام شرکت', 'Dénomination sociale'), OWNER],
          [t('Legal form', 'شکل حقوقی', 'Forme juridique'), OWNER],
          [t('Registered address', 'نشانی ثبت‌شده', 'Siège social'), OWNER],
          [t('Registration number (RCS/SIREN)', 'شماره‌ی ثبت (RCS/SIREN)', 'Immatriculation (RCS/SIREN)'), OWNER],
          [t('VAT number', 'شماره‌ی مالیات بر ارزش افزوده', 'Numéro de TVA intracommunautaire'), OWNER],
          [t('Publication director', 'مدیر انتشار', 'Directeur de la publication'), OWNER],
          [t('Contact', 'راه تماس', 'Contact'), OWNER],
        ],
      },
      {
        kind: 'table',
        title: t('Hosting', 'میزبانی', 'Hébergement'),
        head: [t('Item', 'مورد', 'Rubrique'), t('Details', 'جزئیات', 'Informations')],
        rows: [
          [
            t('Hosting provider', 'شرکت میزبان', 'Hébergeur'),
            t(
              'o2switch (France) — full details to be confirmed by the owner',
              'o2switch (فرانسه)؛ جزئیات کامل را مالک تأیید خواهد کرد',
              'o2switch (France) — coordonnées complètes à confirmer par le propriétaire',
            ),
          ],
        ],
      },
      {
        kind: 'prose',
        title: t('Intellectual property', 'مالکیت فکری', 'Propriété intellectuelle'),
        paragraphs: [
          t(
            'All content of this website, including texts, graphics, the PAX name and its logo, is protected by intellectual property law. Any reproduction or use without the publisher’s prior written permission is prohibited.',
            'همه‌ی محتوای این وب‌سایت، از جمله متن‌ها، گرافیک‌ها، نام PAX و نشان آن، از حمایت قوانین مالکیت فکری برخوردار است. هرگونه بازنشر یا استفاده بدون اجازه‌ی کتبی پیشین ناشر ممنوع است.',
            'L’ensemble du contenu de ce site, notamment les textes, les éléments graphiques, le nom PAX et son logo, est protégé par le droit de la propriété intellectuelle. Toute reproduction ou utilisation sans l’autorisation écrite préalable de l’éditeur est interdite.',
          ),
        ],
      },
    ],
  },
];

export const PLANS: Plan[] = [
  {
    id: 'starter',
    name: t('Starter', 'شروع', 'Starter'),
    for: t('Small teams starting with one module', 'تیم‌های کوچکی که با یک ماژول شروع می‌کنند', 'Petites équipes qui démarrent avec un module'),
    includes: [
      t('PAX Core included', 'PAX Core همراه اشتراک', 'PAX Core inclus'),
      t('One module of your choice', 'یک ماژول به انتخاب شما', 'Un module au choix'),
      t('One legal entity', 'یک شخص حقوقی', 'Une entité juridique'),
      t('Workflows and approvals', 'گردش کار و تأیید', 'Workflows et validations'),
      t('Email support', 'پشتیبانی از راه ایمیل', 'Support par e-mail'),
    ],
    note: t('Add modules or move up at any time.', 'هر زمان ماژول بیفزایید یا به سطح بالاتر بروید.', 'Ajoutez des modules ou changez d’offre à tout moment.'),
  },
  {
    id: 'business',
    name: t('Business', 'کسب‌وکار', 'Business'),
    for: t('Growing companies connecting several modules', 'شرکت‌های در حال رشد که چند ماژول را به هم وصل می‌کنند', 'Entreprises en croissance qui connectent plusieurs modules'),
    includes: [
      t('PAX Core included', 'PAX Core همراه اشتراک', 'PAX Core inclus'),
      t('Several connected modules or a suite', 'چند ماژول متصل یا یک مجموعه', 'Plusieurs modules connectés ou une suite'),
      t('Several legal entities', 'چند شخص حقوقی', 'Plusieurs entités juridiques'),
      t('Reports across legal entities', 'گزارش‌گیری در چند شخص حقوقی', 'Reporting multi-entités'),
      t('External API access (planned)', 'دسترسی به API بیرونی (برنامه‌ریزی‌شده)', 'Accès à l’API externe (planifié)'),
      t('Email support with response times', 'پشتیبانی ایمیلی با زمان پاسخ مشخص', 'Support par e-mail avec délais de réponse'),
    ],
    highlight: true,
  },
  {
    id: 'enterprise',
    name: t('Enterprise', 'سازمانی', 'Entreprise'),
    for: t('Groups with several legal entities and complex governance', 'گروه‌هایی با چند شخص حقوقی و راهبری پیچیده', 'Groupes à plusieurs entités juridiques et à gouvernance complexe'),
    includes: [
      t('PAX Core included', 'PAX Core همراه اشتراک', 'PAX Core inclus'),
      t('All modules, including future ones', 'همه‌ی ماژول‌ها، از جمله ماژول‌های آینده', 'Tous les modules, y compris les futurs'),
      t('Groups and many legal entities', 'گروه‌ها و شمار زیادی شخص حقوقی', 'Groupes et nombreuses entités juridiques'),
      t(
        'Add-ons on request: dedicated database, single sign-on (planned), longer audit retention',
        'افزونه‌ها بنا به درخواست: پایگاه داده‌ی اختصاصی، ورود یکپارچه (برنامه‌ریزی‌شده)، نگهداری طولانی‌تر سوابق ممیزی',
        'Options sur demande : base de données dédiée, authentification unique (planifiée), conservation prolongée de l’audit',
      ),
      t('Terms agreed in a contract', 'شرایط توافقی در قرارداد', 'Conditions convenues par contrat'),
      t('A dedicated account manager', 'مدیر حساب اختصاصی', 'Un responsable de compte dédié'),
    ],
  },
  {
    id: 'early-access',
    name: t('Early access', 'دسترسی زودهنگام', 'Accès anticipé'),
    for: t(
      'Selected companies shaping PAX before general availability',
      'شرکت‌های منتخبی که پیش از عرضه‌ی عمومی در شکل‌دادن به PAX سهیم‌اند',
      'Entreprises sélectionnées qui façonnent PAX avant sa disponibilité générale',
    ),
    includes: [
      t('PAX Core included', 'PAX Core همراه اشتراک', 'PAX Core inclus'),
      t('Modules as they become ready, starting with PAX Projects', 'ماژول‌ها هم‌زمان با آماده‌شدن، با آغاز از PAX Projects', 'Les modules dès qu’ils sont prêts, à commencer par PAX Projects'),
      t('Direct contact with the product team', 'ارتباط مستقیم با تیم محصول', 'Contact direct avec l’équipe produit'),
      t('Your feedback shapes priorities', 'اثرگذاری بازخورد شما بر اولویت‌ها', 'Vos retours orientent les priorités'),
      t('Terms agreed individually', 'شرایط توافقی برای هر شرکت', 'Conditions convenues individuellement'),
    ],
    note: t('Not open yet; by selection.', 'هنوز آغاز نشده؛ با انتخاب.', 'Pas encore ouvert ; sur sélection.'),
  },
];
