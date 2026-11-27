/* Pages of the modules added by the enterprise amendment (ADR-043). All are planned: the pages say what each module will
   do, who it is for and how it works alone, without claiming anything is available. Capabilities come from the
   product map (packages/shared capabilities.ts), so the site and the product never disagree. */
import type { ModulePage, T } from '../types';

const t = (en: string, fr: string, fa: string): T => ({ en, fr, fa });

const portfolio: ModulePage = {
  slug: 'portfolio',
  hero: { title: t('Steer everything you own and run, together.', 'Pilotez ensemble tout ce que vous possédez et exploitez.', 'هر آنچه دارید و اداره می‌کنید، با هم هدایت کنید.'),
    lead: t('Group projects, power plants, factories, companies and investments into portfolios; compare them, set priorities and see one consolidated picture built from the modules that own the data.', 'Regroupez projets, centrales, usines, sociétés et investissements en portefeuilles ; comparez-les, fixez les priorités et obtenez une vue consolidée issue des modules propriétaires des données.', 'پروژه‌ها، نیروگاه‌ها، کارخانه‌ها، شرکت‌ها و سرمایه‌گذاری‌ها را در پورتفولیو گروه کنید؛ مقایسه کنید، اولویت بگذارید و یک تصویر تلفیقی از ماژول‌هایی ببینید که مالک داده‌اند.') },
  who: t('Executives, holding managers, portfolio and investment managers.', 'Dirigeants, holdings, responsables de portefeuille et d’investissement.', 'مدیران ارشد، مدیران هلدینگ، مدیران پورتفولیو و سرمایه‌گذاری.'),
  standalone: t('Basic portfolios are included in PAX Core; the module adds prioritization, scenarios, capacity and benefits.', 'Les portefeuilles de base sont inclus dans PAX Core ; le module ajoute priorisation, scénarios, capacité et bénéfices.', 'پورتفولیوی پایه در PAX Core هست؛ این ماژول اولویت‌بندی، سناریو، ظرفیت و منافع را اضافه می‌کند.'),
  values: [
    { title: t('Not only projects', 'Pas seulement des projets', 'نه فقط پروژه'), text: t('Energy, manufacturing, asset, investment or mixed portfolios.', 'Portefeuilles énergie, industrie, actifs, investissements ou mixtes.', 'پورتفولیوی انرژی، تولید، دارایی، سرمایه‌گذاری یا ترکیبی.') },
    { title: t('Counted once', 'Compté une fois', 'یک بار شمرده می‌شود'), text: t('A plant in two portfolios is never counted twice in totals.', 'Une centrale dans deux portefeuilles n’est jamais comptée deux fois.', 'نیروگاهی که در دو پورتفولیو است در جمع‌ها دو بار شمرده نمی‌شود.') },
    { title: t('No back door', 'Aucune porte dérobée', 'بدون راه دور زدن'), text: t('A portfolio never shows what a person may not see.', 'Un portefeuille ne montre jamais ce qu’une personne ne peut pas voir.', 'پورتفولیو هرگز چیزی را که کسی اجازه‌ی دیدنش را ندارد نشان نمی‌دهد.') },
  ],
  uses: [
    { industry: t('Industrial holding', 'Holding industrielle', 'هلدینگ صنعتی'), text: t('Companies, factories, plants and projects in one management report.', 'Sociétés, usines, centrales et projets dans un même rapport de direction.', 'شرکت‌ها، کارخانه‌ها، نیروگاه‌ها و پروژه‌ها در یک گزارش مدیریتی.'), with: ['portfolio', 'finance', 'company-management'] },
    { industry: t('Renewable energy owner', 'Propriétaire d’énergies renouvelables', 'مالک نیروگاه‌های تجدیدپذیر'), text: t('Operating plants and construction projects side by side.', 'Centrales en exploitation et projets de construction côte à côte.', 'نیروگاه‌های در بهره‌برداری و پروژه‌های احداث در کنار هم.'), with: ['portfolio', 'power-generation', 'project-controls'] },
  ],
  faq: [
    { q: t('Do I need this module to group projects?', 'Faut-il ce module pour regrouper des projets ?', 'برای گروه کردن پروژه‌ها به این ماژول نیاز دارم؟'), a: t('No. Basic portfolios come with PAX Core; this module adds the advanced analysis.', 'Non. Les portefeuilles de base sont dans PAX Core ; ce module ajoute l’analyse avancée.', 'نه. پورتفولیوی پایه همراه PAX Core است؛ این ماژول تحلیل پیشرفته را اضافه می‌کند.') },
    { q: t('Where do the figures come from?', 'D’où viennent les chiffres ?', 'اعداد از کجا می‌آیند؟'), a: t('From the module that owns each figure: progress from project controls, production from power generation, money from finance.', 'Du module propriétaire de chaque chiffre : l’avancement du contrôle de projet, la production du module énergie, l’argent de la finance.', 'از ماژولی که مالک هر عدد است: پیشرفت از کنترل پروژه، تولید از ماژول برق، مبلغ از مالی.') },
  ],
};

const documentControl: ModulePage = {
  slug: 'document-control',
  hero: { title: t('Every document, its right revision, its full history.', 'Chaque document, le bon indice, tout l’historique.', 'هر مدرک، ویرایش درست و سابقه‌ی کامل.'),
    lead: t('Controlled documents, revisions, transmittals, review cycles and client codes, for projects and for operating sites alike.', 'Documents contrôlés, indices, bordereaux, cycles de revue et codes client, pour les projets comme pour les sites en exploitation.', 'مدارک کنترل‌شده، ویرایش‌ها، ترانسمیتال، چرخه‌ی بازبینی و کد کارفرما، هم برای پروژه‌ها و هم برای سایت‌های در بهره‌برداری.') },
  who: t('Document controllers, engineers, project and plant managers.', 'Gestionnaires documentaires, ingénieurs, chefs de projet et d’usine.', 'کنترل‌کنندگان مدارک، مهندسان، مدیران پروژه و واحد.'),
  standalone: t('Works alone for any organisation that must control documents; engineering and correspondence connect when present.', 'Fonctionne seul pour toute organisation devant maîtriser ses documents ; ingénierie et courrier s’y connectent s’ils sont présents.', 'برای هر سازمانی که باید مدارکش را کنترل کند به‌تنهایی کار می‌کند؛ مهندسی و مکاتبات در صورت وجود وصل می‌شوند.'),
  values: [
    { title: t('One current revision', 'Un seul indice en vigueur', 'یک ویرایش معتبر'), text: t('Superseded revisions are kept and marked, never mixed up.', 'Les indices remplacés sont conservés et signalés, jamais confondus.', 'ویرایش‌های قدیمی نگه داشته و علامت می‌خورند و با ویرایش معتبر اشتباه نمی‌شوند.') },
    { title: t('Review cycles with due dates', 'Cycles de revue avec échéances', 'چرخه‌ی بازبینی با مهلت'), text: t('Client codes 1 to 4 and overdue answers in plain sight.', 'Codes client 1 à 4 et réponses en retard bien visibles.', 'کدهای ۱ تا ۴ کارفرما و پاسخ‌های دیرشده جلوی چشم.') },
    { title: t('Projects and operations', 'Projets et exploitation', 'پروژه و بهره‌برداری'), text: t('As-built documents move to the plant at handover.', 'Les dossiers des ouvrages exécutés passent à l’installation à la réception.', 'مدارک چون‌ساخت هنگام تحویل به واحد منتقل می‌شوند.') },
  ],
  uses: [
    { industry: t('Engineering firm', 'Bureau d’études', 'شرکت مهندسی'), text: t('Deliverables, transmittals and client comments on every project.', 'Livrables, bordereaux et commentaires client sur chaque projet.', 'مدارک، ترانسمیتال و نظرات کارفرما در هر پروژه.'), with: ['document-control', 'engineering', 'correspondence'] },
    { industry: t('Process safety consultancy', 'Conseil en sécurité des procédés', 'مشاور ایمنی فرایند'), text: t('Study reports and P&ID references under control.', 'Rapports d’étude et références P&ID maîtrisés.', 'گزارش مطالعات و ارجاع P&ID تحت کنترل.'), with: ['document-control', 'risk'] },
  ],
  faq: [
    { q: t('Is this the same as file storage?', 'Est-ce un simple stockage de fichiers ?', 'آیا همان ذخیره‌ی فایل است؟'), a: t('No. Files are stored by PAX Core; document control adds revisions, approvals, transmittals and review codes.', 'Non. Les fichiers sont stockés par PAX Core ; la gestion documentaire ajoute indices, validations, bordereaux et codes de revue.', 'نه. فایل را PAX Core نگه می‌دارد؛ کنترل مدارک ویرایش، تأیید، ترانسمیتال و کد بازبینی را اضافه می‌کند.') },
    { q: t('Does it follow ISO 19650?', 'Suit-il l’ISO 19650 ?', 'آیا از ISO 19650 پیروی می‌کند؟'), a: t('It is designed on its practices (states, revisions, transmittals); no certification is claimed.', 'Il s’inspire de ses pratiques (états, indices, bordereaux) ; aucune certification n’est revendiquée.', 'بر اساس روش‌های آن طراحی می‌شود (وضعیت، ویرایش، ترانسمیتال)؛ ادعای گواهی ندارد.') },
  ],
};

const sales: ModulePage = {
  slug: 'sales',
  hero: { title: t('From first contact to cash, with the margin in view.', 'Du premier contact à l’encaissement, la marge en vue.', 'از اولین تماس تا وصول، با حاشیه سود جلوی چشم.'),
    lead: t('Leads, opportunities, quotations, orders, price lists, returns and commissions, with credit limits and margin control before you commit.', 'Pistes, opportunités, devis, commandes, tarifs, retours et commissions, avec encours et contrôle de marge avant engagement.', 'سرنخ، فرصت، پیش‌فاکتور، سفارش، فهرست قیمت، مرجوعی و پورسانت، با سقف اعتبار و کنترل حاشیه سود پیش از تعهد.') },
  who: t('Sales teams, sales managers, agents and dealers.', 'Équipes commerciales, directeurs commerciaux, agents et revendeurs.', 'تیم‌های فروش، مدیران فروش، نمایندگان و فروشندگان.'),
  standalone: t('Works alone with an external accounting system; inventory and finance connect when present.', 'Fonctionne seul avec une comptabilité externe ; stocks et finance s’y connectent s’ils sont présents.', 'با نرم‌افزار حسابداری بیرونی هم به‌تنهایی کار می‌کند؛ انبار و مالی در صورت وجود وصل می‌شوند.'),
  values: [
    { title: t('Margin before approval', 'La marge avant validation', 'حاشیه سود پیش از تأیید'), text: t('Below the threshold, the discount goes to approval.', 'Sous le seuil, la remise part en validation.', 'زیر آستانه، تخفیف به گردش تأیید می‌رود.') },
    { title: t('Agency or own stock', 'Agence ou stock propre', 'نمایندگی یا کالای خود'), text: t('Commission sales and own-stock sales are kept apart.', 'Ventes à la commission et ventes de stock propre restent distinctes.', 'فروش پورسانتی و فروش کالای خود از هم جدا می‌مانند.') },
    { title: t('Every channel', 'Tous les canaux', 'همه‌ی کانال‌ها'), text: t('Wholesale, retail, dealers and distributors on one customer record.', 'Gros, détail, revendeurs et distributeurs sur une même fiche client.', 'عمده، خرده، فروشنده و توزیع‌کننده روی یک پرونده‌ی مشتری.') },
  ],
  uses: [
    { industry: t('Trading company', 'Société de négoce', 'شرکت بازرگانی'), text: t('Orders, deliveries and margins by branch, brand and customer.', 'Commandes, livraisons et marges par agence, marque et client.', 'سفارش، تحویل و حاشیه سود بر اساس شعبه، برند و مشتری.'), with: ['sales', 'inventory', 'finance'] },
    { industry: t('Industrial equipment seller', 'Vendeur d’équipements industriels', 'فروشنده‌ی تجهیزات صنعتی'), text: t('Customer orders bought back-to-back from the manufacturer.', 'Commandes clients achetées en back-to-back au fabricant.', 'سفارش مشتری که Back-to-Back از سازنده تأمین می‌شود.'), with: ['sales', 'procurement'] },
  ],
  faq: [
    { q: t('Can I sell services, not goods?', 'Puis-je vendre des services ?', 'می‌توانم خدمات بفروشم؟'), a: t('Yes. Stock is only involved when items are stocked.', 'Oui. Le stock n’intervient que pour les articles stockés.', 'بله. انبار فقط برای کالای انبارشدنی درگیر می‌شود.') },
    { q: t('Is revenue recognised by IFRS 15?', 'Le chiffre d’affaires suit-il IFRS 15 ?', 'آیا شناسایی درآمد طبق IFRS 15 است؟'), a: t('Revenue is recorded by the finance module under the country pack rules, after expert validation.', 'Le chiffre d’affaires est comptabilisé par la finance selon le pack pays, après validation experte.', 'درآمد را ماژول مالی طبق قواعد بسته‌ی کشور و پس از اعتبارسنجی تخصصی ثبت می‌کند.') },
  ],
};

const inventory: ModulePage = {
  slug: 'inventory',
  hero: { title: t('One stock ledger for every warehouse.', 'Un seul registre de stock pour tous les entrepôts.', 'یک دفتر موجودی برای همه‌ی انبارها.'),
    lead: t('Receipts, issues, transfers, reservations, lots, serials and expiry dates; legal ownership, physical place and stock status kept apart.', 'Entrées, sorties, transferts, réservations, lots, séries et péremption ; propriété juridique, lieu physique et statut distincts.', 'ورود، خروج، انتقال، رزرو، Lot، سریال و تاریخ انقضا؛ مالکیت قانونی، محل فیزیکی و وضعیت موجودی جدا از هم.') },
  who: t('Storekeepers, logistics, purchasing and production teams.', 'Magasiniers, logistique, achats et production.', 'انبارداران، لجستیک، خرید و تولید.'),
  standalone: t('Works alone for stock control; purchasing, sales, production and finance connect when present.', 'Fonctionne seul pour la gestion de stock ; achats, ventes, production et finance s’y connectent.', 'برای کنترل موجودی به‌تنهایی کار می‌کند؛ خرید، فروش، تولید و مالی در صورت وجود وصل می‌شوند.'),
  values: [
    { title: t('Never counted twice', 'Jamais compté deux fois', 'هرگز دو بار شمرده نمی‌شود'), text: t('Every quantity comes from one movement ledger.', 'Chaque quantité vient d’un seul registre de mouvements.', 'هر مقدار از یک دفتر حرکت موجودی می‌آید.') },
    { title: t('Not yours, not counted', 'Pas à vous, pas compté', 'مال شما نیست، شمرده نمی‌شود'), text: t('Consignment, in-transit and third-party stock stay out of your inventory.', 'Dépôt-vente, transit et stock de tiers restent hors de votre stock.', 'کالای امانی، در راه و متعلق به دیگران جزو موجودی شما نیست.') },
    { title: t('Many warehouses', 'Plusieurs entrepôts', 'چند انبار'), text: t('Sites, warehouses and bins with transfers between them.', 'Sites, entrepôts et emplacements avec transferts.', 'سایت، انبار و محل با انتقال بین آن‌ها.') },
  ],
  uses: [
    { industry: t('Distributor', 'Distributeur', 'توزیع‌کننده'), text: t('Stock per branch, reorder points and deliveries with proof.', 'Stock par agence, points de commande et livraisons prouvées.', 'موجودی هر شعبه، نقطه‌ی سفارش و تحویل با رسید.'), with: ['inventory', 'sales', 'procurement'] },
    { industry: t('Factory', 'Usine', 'کارخانه'), text: t('Raw materials, work in progress and finished goods.', 'Matières premières, en-cours et produits finis.', 'مواد اولیه، کالای در جریان ساخت و محصول نهایی.'), with: ['inventory', 'manufacturing'] },
  ],
  faq: [
    { q: t('Who values the stock?', 'Qui valorise le stock ?', 'ارزش موجودی را چه کسی حساب می‌کند؟'), a: t('Finance, with the method of your country pack (IAS 2 and local rules).', 'La finance, selon la méthode de votre pack pays (IAS 2 et règles locales).', 'ماژول مالی، با روش بسته‌ی کشور شما (IAS 2 و قواعد محلی).') },
    { q: t('Barcodes?', 'Codes-barres ?', 'بارکد؟'), a: t('Barcode and QR scanning are part of the module design.', 'La lecture code-barres et QR fait partie du module.', 'خواندن بارکد و QR جزو طراحی ماژول است.') },
  ],
};

const trade: ModulePage = {
  slug: 'trade',
  hero: { title: t('Imports and exports, from order to landed cost.', 'Import et export, de la commande au coût rendu.', 'واردات و صادرات، از سفارش تا قیمت تمام‌شده.'),
    lead: t('Incoterms with their rule version and place, shipments and containers, forwarders, trade documents, customs references, letters of credit and the true landed cost of each item.', 'Incoterms avec version et lieu, expéditions et conteneurs, transitaires, documents, références douanières, crédits documentaires et coût rendu réel.', 'اینکوترمز با نسخه و محل، محموله و کانتینر، فورواردر، اسناد تجاری، مرجع گمرکی، اعتبار اسنادی و قیمت تمام‌شده‌ی واقعی هر کالا.') },
  who: t('Importers, exporters, trade and logistics teams.', 'Importateurs, exportateurs, équipes commerce et logistique.', 'واردکنندگان، صادرکنندگان، تیم‌های بازرگانی و لجستیک.'),
  standalone: t('Needs Procurement for orders; Inventory and Finance connect for receipts and valuation.', 'Nécessite les Achats pour les commandes ; Stocks et Finance s’y connectent.', 'برای سفارش به خرید نیاز دارد؛ انبار و مالی برای رسید و ارزش‌گذاری وصل می‌شوند.'),
  values: [
    { title: t('True landed cost', 'Coût rendu réel', 'قیمت تمام‌شده‌ی واقعی'), text: t('Freight, duties and handling allocated by quantity, weight, volume or value.', 'Fret, droits et manutention répartis par quantité, poids, volume ou valeur.', 'کرایه، حقوق گمرکی و هزینه‌ی تخلیه بر اساس مقدار، وزن، حجم یا ارزش تسهیم می‌شود.') },
    { title: t('Documents in order', 'Documents en ordre', 'اسناد مرتب'), text: t('Invoice, packing list, bill of lading and origin in one shipment file.', 'Facture, colisage, connaissement et origine dans un même dossier.', 'فاکتور، Packing List، بارنامه و گواهی مبدأ در یک پرونده‌ی محموله.') },
    { title: t('Rules by country', 'Règles par pays', 'قواعد هر کشور'), text: t('Customs and trade rules come from country packs, never hard-coded.', 'Règles douanières via les packs pays, jamais codées en dur.', 'قواعد گمرکی و تجاری از بسته‌ی کشور می‌آیند، نه از کد ثابت.') },
  ],
  uses: [
    { industry: t('Importer', 'Importateur', 'واردکننده'), text: t('Foreign suppliers, multi-currency orders and shipments to the warehouse.', 'Fournisseurs étrangers, commandes multidevises et expéditions vers l’entrepôt.', 'تأمین‌کنندگان خارجی، سفارش چندارزی و محموله تا انبار.'), with: ['trade', 'procurement', 'inventory', 'finance'] },
    { industry: t('Exporter', 'Exportateur', 'صادرکننده'), text: t('Export orders, documents and letters of credit.', 'Commandes export, documents et crédits documentaires.', 'سفارش صادراتی، اسناد و اعتبار اسنادی.'), with: ['trade', 'sales', 'finance'] },
  ],
  faq: [
    { q: t('Is customs compliance guaranteed?', 'La conformité douanière est-elle garantie ?', 'آیا انطباق گمرکی تضمین می‌شود؟'), a: t('No compliance is claimed before expert validation for each country.', 'Aucune conformité n’est revendiquée avant validation experte pour chaque pays.', 'پیش از اعتبارسنجی تخصصی برای هر کشور، هیچ ادعای انطباقی نیست.') },
    { q: t('Which Incoterms?', 'Quels Incoterms ?', 'کدام اینکوترمز؟'), a: t('Each term keeps its rule version (for example ICC Incoterms 2020) and the agreed place.', 'Chaque terme garde sa version (par exemple ICC Incoterms 2020) et le lieu convenu.', 'هر شرط نسخه‌ی قاعده (مثلاً ICC Incoterms 2020) و محل توافق‌شده را نگه می‌دارد.') },
  ],
};

const manufacturing: ModulePage = {
  slug: 'manufacturing',
  hero: { title: t('Run one factory or ten, and compare them.', 'Pilotez une usine ou dix, et comparez-les.', 'یک کارخانه یا ده کارخانه را اداره و مقایسه کنید.'),
    lead: t('Bills of materials and recipes, planning and MRP, work orders, shop floor, traceability, scrap and OEE, with cost from finance and stock from inventory.', 'Nomenclatures et recettes, planification et MRP, ordres de fabrication, atelier, traçabilité, rebuts et TRS, avec coûts et stocks des modules dédiés.', 'BOM و فرمول، برنامه‌ریزی و MRP، دستور تولید، کارگاه، ردیابی، ضایعات و OEE، با بهای تمام‌شده از مالی و موجودی از انبار.') },
  who: t('Plant managers, planners, production supervisors and cost controllers.', 'Directeurs d’usine, planificateurs, chefs d’atelier et contrôleurs de gestion.', 'مدیران کارخانه، برنامه‌ریزان، سرپرستان تولید و کنترل‌کنندگان هزینه.'),
  standalone: t('Needs Inventory for materials; purchasing, maintenance, quality and finance connect when present.', 'Nécessite les Stocks pour les matières ; achats, maintenance, qualité et finance s’y connectent.', 'برای مواد به انبار نیاز دارد؛ خرید، نگهداری، کیفیت و مالی در صورت وجود وصل می‌شوند.'),
  values: [
    { title: t('Discrete and process', 'Discret et procédé', 'گسسته و فرایندی'), text: t('Designed for discrete, batch and process manufacturing.', 'Conçu pour la production discrète, par lots et de procédé.', 'برای تولید گسسته، بچ و فرایندی طراحی می‌شود.') },
    { title: t('Factory by factory', 'Usine par usine', 'کارخانه به کارخانه'), text: t('Each factory with its lines and stores, compared in one portfolio.', 'Chaque usine avec ses lignes et magasins, comparée dans un portefeuille.', 'هر کارخانه با خطوط و انبارهایش، مقایسه‌شده در یک پورتفولیو.') },
    { title: t('Real cost', 'Coût réel', 'بهای واقعی'), text: t('Production cost flows to finance; no second accounting engine.', 'Le coût de production va à la finance ; pas de second moteur comptable.', 'بهای تولید به مالی می‌رود؛ موتور حسابداری دوم ساخته نمی‌شود.') },
  ],
  uses: [
    { industry: t('Multi-factory group', 'Groupe multi-usines', 'گروه چندکارخانه‌ای'), text: t('Output, OEE, unit cost and downtime per factory.', 'Production, TRS, coût unitaire et arrêts par usine.', 'تولید، OEE، بهای واحد و توقف هر کارخانه.'), with: ['manufacturing', 'inventory', 'equipment', 'finance'] },
    { industry: t('Process plant', 'Usine de procédé', 'واحد فرایندی'), text: t('Batches, yields and traceability of each lot.', 'Lots, rendements et traçabilité.', 'بچ، بازده و ردیابی هر Lot.'), with: ['manufacturing', 'inventory', 'hse-quality'] },
  ],
  faq: [
    { q: t('Does PAX replace our MES or SCADA?', 'PAX remplace-t-il notre MES ou SCADA ?', 'آیا PAX جایگزین MES یا SCADA ما می‌شود؟'), a: t('No. PAX connects to them; it is not a control system.', 'Non. PAX s’y connecte ; ce n’est pas un système de contrôle.', 'نه. PAX به آن‌ها وصل می‌شود؛ سامانه‌ی کنترل نیست.') },
    { q: t('How is OEE computed?', 'Comment le TRS est-il calculé ?', 'OEE چگونه حساب می‌شود؟'), a: t('Availability × performance × quality, following ISO 22400.', 'Disponibilité × performance × qualité, selon l’ISO 22400.', 'دسترس‌پذیری × عملکرد × کیفیت، طبق ISO 22400.') },
  ],
};

const powerGeneration: ModulePage = {
  slug: 'power-generation',
  hero: { title: t('Operate your power plants, not fake projects.', 'Exploitez vos centrales, pas de faux projets.', 'نیروگاه‌هایتان را اداره کنید، نه پروژه‌ی ساختگی.'),
    lead: t('Metering, production and losses, PPAs and tariffs, energy billing and settlement, performance ratio, availability and investor reporting for every solar, wind or other plant.', 'Comptage, production et pertes, PPA et tarifs, facturation et règlement, PR, disponibilité et reporting investisseurs pour chaque centrale.', 'کنتور، تولید و تلفات، PPA و تعرفه، صورتحساب و تسویه‌ی انرژی، PR، دسترس‌پذیری و گزارش سرمایه‌گذار برای هر نیروگاه خورشیدی، بادی یا دیگر.') },
  who: t('Plant owners, asset managers, O&M teams and investors.', 'Propriétaires de centrales, gestionnaires d’actifs, équipes O&M et investisseurs.', 'مالکان نیروگاه، مدیران دارایی، تیم‌های بهره‌برداری و نگهداری و سرمایه‌گذاران.'),
  standalone: t('Works alone with an external accounting system (export); finance, maintenance and contracts connect when present.', 'Fonctionne seul avec une comptabilité externe (export) ; finance, maintenance et contrats s’y connectent.', 'با حسابداری بیرونی (خروجی) به‌تنهایی کار می‌کند؛ مالی، نگهداری و قرارداد در صورت وجود وصل می‌شوند.'),
  values: [
    { title: t('Metering to cash', 'Du compteur à l’encaissement', 'از کنتور تا وصول'), text: t('Validated readings become energy invoices and receivables.', 'Les relevés validés deviennent factures et créances.', 'قرائت تأییدشده صورتحساب انرژی و مطالبات می‌شود.') },
    { title: t('Standard indicators', 'Indicateurs normalisés', 'شاخص‌های استاندارد'), text: t('Performance ratio and availability following IEC 61724.', 'PR et disponibilité selon la CEI 61724.', 'PR و دسترس‌پذیری طبق IEC 61724.') },
    { title: t('Plants under construction too', 'Centrales en construction aussi', 'نیروگاه در حال احداث هم'), text: t('The construction project attaches to the plant it builds.', 'Le projet de construction se rattache à la centrale qu’il construit.', 'پروژه‌ی احداث به نیروگاهی که می‌سازد وصل می‌شود.') },
  ],
  uses: [
    { industry: t('Solar portfolio owner', 'Propriétaire de parcs solaires', 'مالک چند نیروگاه خورشیدی'), text: t('Fifteen plants compared on yield, availability and revenue.', 'Quinze centrales comparées sur productible, disponibilité et revenus.', 'پانزده نیروگاه مقایسه‌شده بر اساس بازده، دسترس‌پذیری و درآمد.'), with: ['power-generation', 'portfolio', 'finance'] },
    { industry: t('Independent power producer', 'Producteur indépendant', 'تولیدکننده‌ی مستقل برق'), text: t('PPAs, tariffs, settlements and plant maintenance.', 'PPA, tarifs, règlements et maintenance.', 'PPA، تعرفه، تسویه و نگهداری نیروگاه.'), with: ['power-generation', 'contracts', 'equipment'] },
  ],
  faq: [
    { q: t('Do I need project controls to manage a plant?', 'Faut-il le contrôle de projet pour gérer une centrale ?', 'برای مدیریت نیروگاه به کنترل پروژه نیاز دارم؟'), a: t('No. A plant is an operational unit; projects are only used to build or change it.', 'Non. Une centrale est une unité opérationnelle ; les projets servent seulement à la construire ou la modifier.', 'نه. نیروگاه یک واحد عملیاتی است؛ پروژه فقط برای ساختن یا تغییر آن به کار می‌رود.') },
    { q: t('Can readings come from SCADA?', 'Les relevés peuvent-ils venir du SCADA ?', 'قرائت‌ها می‌توانند از SCADA بیایند؟'), a: t('Yes, through an integration; manual and file imports are also planned.', 'Oui, par intégration ; la saisie et l’import de fichiers sont aussi prévus.', 'بله، از راه اتصال؛ ورود دستی و فایل هم پیش‌بینی شده است.') },
  ],
};

const risk: ModulePage = {
  slug: 'risk',
  hero: { title: t('Process safety studies done properly.', 'Des études de sécurité des procédés bien faites.', 'مطالعات ایمنی فرایند به روش درست.'),
    lead: t('HAZOP, HAZID, what-if, FMEA, bow-tie, LOPA and SIL worksheets built on their methods, with recommendations followed to closure and studies revalidated on time.', 'Feuilles HAZOP, HAZID, What-if, AMDE, nœud papillon, LOPA et SIL fidèles à leurs méthodes, recommandations suivies et revalidations à temps.', 'کاربرگ‌های HAZOP، HAZID، What-if، FMEA، Bow-Tie، LOPA و SIL بر اساس روش خودشان، با پیگیری توصیه‌ها تا بستن و بازاعتبارسنجی به‌موقع.') },
  who: t('Process safety engineers, HSE managers, consultancies and plant operators.', 'Ingénieurs sécurité procédés, responsables HSE, cabinets de conseil et exploitants.', 'مهندسان ایمنی فرایند، مدیران HSE، شرکت‌های مشاور و بهره‌برداران.'),
  standalone: t('Works alone for consultancies; document control and HSE connect when present.', 'Fonctionne seul pour les cabinets ; gestion documentaire et HSE s’y connectent.', 'برای مشاوران به‌تنهایی کار می‌کند؛ کنترل مدارک و HSE در صورت وجود وصل می‌شوند.'),
  values: [
    { title: t('Real worksheets', 'De vraies feuilles d’étude', 'کاربرگ واقعی'), text: t('Nodes, design intent, guidewords, causes, consequences, safeguards, risk before and after.', 'Nœuds, intention, mots-guides, causes, conséquences, barrières, risque avant et après.', 'Node، هدف طراحی، Guideword، علت، پیامد، Safeguard، ریسک پیش و پس.') },
    { title: t('Actions to closure', 'Actions jusqu’à clôture', 'اقدام تا بستن'), text: t('Every recommendation has an owner, a due date and evidence.', 'Chaque recommandation a un responsable, une échéance et une preuve.', 'هر توصیه مسئول، مهلت و شواهد بستن دارد.') },
    { title: t('No unverified numbers', 'Pas de chiffres non vérifiés', 'بدون عدد تأییدنشده'), text: t('Quantitative results only from validated engines.', 'Résultats quantitatifs uniquement issus de moteurs validés.', 'نتیجه‌ی کمی فقط از موتورهای اعتبارسنجی‌شده.') },
  ],
  uses: [
    { industry: t('Refinery', 'Raffinerie', 'پالایشگاه'), text: t('Unit HAZOPs, MOC and recommendations tracked across units.', 'HAZOP par unité, MOC et recommandations suivies.', 'HAZOP هر واحد، مدیریت تغییر و پیگیری توصیه‌ها در همه‌ی واحدها.'), with: ['risk', 'hse-quality', 'equipment'] },
    { industry: t('Consultancy', 'Cabinet de conseil', 'شرکت مشاور'), text: t('Studies for many clients with professional reports.', 'Études pour de nombreux clients avec rapports professionnels.', 'مطالعه برای کارفرمایان مختلف با گزارش حرفه‌ای.'), with: ['risk', 'document-control'] },
  ],
  faq: [
    { q: t('Can I buy only HAZOP?', 'Puis-je acheter seulement HAZOP ?', 'می‌توانم فقط HAZOP بخرم؟'), a: t('Yes. Each study type is sold on its own.', 'Oui. Chaque type d’étude est vendu séparément.', 'بله. هر نوع مطالعه جدا فروخته می‌شود.') },
    { q: t('Which standards?', 'Quelles normes ?', 'کدام استانداردها؟'), a: t('Designed on IEC 61882, IEC 61511 and CCPS guidance; no certification is claimed.', 'Conçu selon la CEI 61882, la CEI 61511 et le CCPS ; aucune certification revendiquée.', 'بر اساس IEC 61882، IEC 61511 و راهنمای CCPS طراحی می‌شود؛ ادعای گواهی ندارد.') },
  ],
};

export default [portfolio, documentControl, sales, inventory, trade, manufacturing, powerGeneration, risk];
