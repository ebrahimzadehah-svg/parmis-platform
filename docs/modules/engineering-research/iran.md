# Engineering document control practice and software in Iran (as of 2026)

Scope note: researched in Persian and English on 2026-12-05. Most Iran-specific sources on this topic are practitioner blogs, training sites and vendor pages. Official IPS texts, NIOC/PEDEC procedures and Plan and Budget Organization (PBO) publication PDFs could not be fetched or are not publicly indexed. Treat anything not marked as a statute or contract condition as common practice, not a binding rule.

## 1. Employer standards and project practice: numbering, MDR, review codes, transmittals, comment sheets, vendor documents, as-built and handover

### Takeaway
No single national rule sets review codes or turnaround times. In Iranian EPC and oil-and-gas projects, each employer or project issues its own procedures: a numbering procedure, a coordination procedure and a DCC procedure. These typically follow the international EPC model. Elements are: an MDR (also called a DCI); a document class or purpose of issue (FA, FR, FI; IFA, IFR, IFC, IFS…); transmittals; a single comment and reply sheet; review status codes (AP, AN, CM, RE/RJ, NC, or "Code 1/2/3"); VDRL/VPIS for vendors; and a Final Data Book at handover. In the oil sector, the only formal IPS standard for numbering found is IPS-E-PR-308.

### Cited Findings
**IPS (Iranian Petroleum Standards)**
- IPS-E-GN-100 is the IPS *units* standard ("Engineering Standard for Units"), not a documentation standard. The premise in the brief is therefore wrong. — [Scribd copy of IPS index e-gn-000](https://www.scribd.com/document/597289325/e-gn-000)
- IPS-E-PR-308 "Engineering Standard for Numbering System" (original edition March 1996) covers numbering of equipment, instruments, electrical systems, piping lines, buildings and structures, specifications, drawings and other documents for oil, gas and petrochemical projects. Section 14 is the "Drawings Numbering System", including isometric numbering. The detailed rules were not retrievable. — [Scribd copy](https://www.scribd.com/document/391548104/Document-Numbering-System); [IPS index](https://www.scribd.com/document/597289325/e-gn-000)
- IPS-E-GN-000 (11th edition, June 2020) is the index of IPS standards and standard drawings. It uses discipline codes including D (Drawing) and G (General). The official list is hosted at ips.mop.ir. — [Scribd copy of IPS-E-GN-000(11)](https://www.scribd.com/document/597289325/e-gn-000)
- No public NIOC, PEDEC, NIGC, NPC or NIORDC document-control procedure (review codes, turnaround, transmittal format) was found. One Scribd transmittal procedure shows replies to vendors sent from a pidec.com address. Its link to PEDEC/NIOC is unverified. — [search result, Scribd](https://www.scribd.com/document/523456469/1231-DE-00-DC-PCJ-001-01)

**Document classes, purpose of issue and review codes (Iranian EPC practice, per a project-control practitioner blog)**
- Document classes:
  - **FA** (for approval): the contractor must incorporate the comments and may not use the document for the next step until approved. It becomes usable for design, procurement or construction only when stamped AFC. FA documents are explicitly excluded from "deemed approved" (در حکم تأیید).
  - **FR** (for review): comments must be incorporated, but the contractor may proceed at its own risk.
  - **FI** (for information): comments do not stop work.
  — [saeeddarabi64.blogfa.com](https://saeeddarabi64.blogfa.com/category/2?p=2)
- Review status codes: AP (approved), AN (approved as noted, minor corrections), CM (commented), RE/RJ (rejected, re-issue), AC (approved for construction), NC (no comment, FI only). Purpose-of-issue codes: IFI, IFR, RPL (reply to consultant), IFA, IFC, IFS (issued as-built, «عین ساخت»). — [saeeddarabi64.blogfa.com](https://saeeddarabi64.blogfa.com/category/2?p=2)
- The comment sheet and the contractor's reply (جوابیه) are on one shared form, not two separate forms. The transmittal must at least give, per document: title, number, class, page count, purpose of issue and number of copies. — [saeeddarabi64.blogfa.com](https://saeeddarabi64.blogfa.com/category/2?p=2)
- A DCC practitioner blog describes a "Code 1, Code 2, Code 3" approval status in the contractor → consultant → employer chain without defining the codes. Comment sheets are auto-numbered, and repeated comments are flagged so rework can be attributed. The client records a conclusion on the reply sheet. — [ali-mohammadi64.blogfa.com](https://ali-mohammadi64.blogfa.com/)
- A coordination-procedure product page says each document gets a code, and each version gets its own transmittal code and comment-sheet code. — [dehghanpm.com, روش هماهنگی پروژه](https://dehghanpm.com/product/coordination-procedure/)
- Status vocabulary used by an Iranian DCC vendor: AFC («مورد تأیید برای اجرا»), FA, FC, FI, FT (for tender), IFA, IFI. These are configurable in master data. A document may carry two numbers: the contractor/MDR number and the client/consultant number. A project may run several transmittal numbering series, for example one for the client and one for subcontractors. — [varjavandco.com/dcc](https://www.varjavandco.com/dcc/)
- The A–D scheme seen internationally: A approved; B approved with comments, proceed and resubmit; C not approved, resubmit; D rejected. Meanings differ between projects. — [SlideShare, document control definitions](https://www.slideshare.net/slideshow/document-control-best-practices-and-definitions/256451806)

**MDR, vendor documents, final book**
- MDR (= DCI) fields in Iranian practice include: document code and title, man-hours, weight factor, discipline, sub-phase, revision status, latest status and delay. The engineering schedule and cash flow are built from it. Excel is the most common tool. — [ali-mohammadi64.blogfa.com](https://ali-mohammadi64.blogfa.com/)
- Final Data Book (کتابچه نهایی / Vendor Data Book): it collects all approved documents from all phases, in hard and soft copy in the contractual quantities. Its index is prepared after the MDR and VPIS lists are approved, under a project Final Data Book Procedure issued to all vendors and sub-vendors at the start. It includes packing lists, IRN, MCC, MTC and certificates. Drawings are delivered as PDF/A plus native CAD. — [ali-mohammadi64.blogfa.com](https://ali-mohammadi64.blogfa.com/); [ali-mohammadi-dcc.blogsky.com (VPIS)](https://ali-mohammadi-dcc.blogsky.com/page-1)
- Duties listed for a «کارشناس کنترل مدارک (DCC)»: numbering per procedure with the disciplines; tracking design, distribution, circulation and review; preparing forms (transmittal, comment sheet); maintaining the MDR; weekly and monthly DCC reports; electronic archive. — [iranestekhdam.ir](https://iranestekhdam.ir/blog/%D8%B4%D8%B1%D8%AD-%D9%88%D8%B8%D8%A7%DB%8C%D9%81-%DA%A9%D8%A7%D8%B1%D8%B4%D9%86%D8%A7%D8%B3-%DA%A9%D9%86%D8%AA%D8%B1%D9%84-%D8%A7%D8%B3%D9%86%D8%A7%D8%AF-%D9%88-%D9%85%D8%AF%D8%A7%D8%B1%DA%A9/); [rahtapm.com](https://rahtapm.com/%D9%88%D8%B8%D8%A7%DB%8C%D9%81-%DA%A9%D8%A7%D8%B1%D8%B4%D9%86%D8%A7%D8%B3-%DA%A9%D9%86%D8%AA%D8%B1%D9%84-%D9%85%D8%AF%D8%A7%D8%B1%DA%A9-%D9%88-%D9%85%D8%B3%D8%AA%D9%86%D8%AF%D8%A7%D8%AA-dcc/)
- A generic Iranian coding guide (ISO 9001 oriented) uses `ORG-UNIT-TYPE-SERIAL` for system documents (for example FA-QA-IN-0005) and `Type-Project-Discipline-Ver-Date-Seq` for drawing files. It is not an employer standard. — [tadbirafza.com](https://tadbirafza.com/coding-instruction/)

### Inferences
- PAX should keep everything configurable per project and per counter-party: numbering segments, document classes, purpose-of-issue codes, review codes and turnaround times. It should ship presets: an "Iranian EPC" preset (FA/FR/FI + AP/AN/CM/RJ/NC, IFA/IFR/IFC/IFS, RPL) and a "Code 1–4 / A–D" preset.
- A document needs dual numbering (contractor number and employer number) and multiple transmittal series per counter-party.
- The comment sheet and the reply should be one record with per-comment response and closure. Per-version comment-sheet numbering and repeat-comment flags are valued.
- "Deemed approved" must be a per-class switch: allowed for FR/FI, never for FA.
- Handover needs a Final Data Book builder driven by the MDR and VPIS.

### Gaps
- Exact NIOC, PEDEC, NIGC, NPC, NIORDC, MAPNA, Tavanir and regional-electricity document-control procedures: none are public. Review-code sets and turnaround days (commonly 14 or 21 days in international EPC) could not be verified for Iranian employers.
- The meaning of "کد ۱ تا ۴" in Iranian employer procedures was not found in any primary source.
- The full IPS-E-PR-308 drawing-numbering rules were not retrieved. The official portal is ips.mop.ir.
- No Ministry of Energy, Tavanir or MAPNA document-coding guideline was found online.

## 2. Plan and Budget Organization publications, شرح خدمات and شرایط عمومی پیمان

### Takeaway
For public works under the نظام فنی و اجرایی, the binding baseline is Article 22 of the General Conditions of Contract (شرایط عمومی پیمان, نشریه ۴۳۱۱):
- the contractor submits workshop drawings and as-built drawings in **three copies, one reproducible**;
- the consultant reviews and approves them;
- all instructions go through the consultant in writing;
- as-built drawings and O&M manuals are due **before provisional handover (Article 39)**.

Article 22 sets **no fixed review period in days**. Timing follows the work schedule or the special conditions (شرایط خصوصی). Consultant scope-of-services texts include reviewing contractors' workshop and as-built drawings.

### Cited Findings
- Art. 22 (الف): drawings and specifications stamped by the consultant are given free, in the number stated or two copies. One latest-revision set is kept on site. The original stays with the consultant. — [edalatsara.com, ماده ۲۲](https://edalatsara.com/rules/شرایط-عمومی-پیمان/ماده-22---ترتیب-گردش-مدارک،-نقشه‌ها-و-ابلاغ-دستور-کارها)
- Art. 22 (ب, پ): the contractor must check the drawings before work and report errors in time. The consultant issues corrections "in line with the work schedule". If the contractor objects and the consultant confirms, the employer decides, and the contractor is then not responsible for design accuracy. — [same](https://edalatsara.com/rules/شرایط-عمومی-پیمان/ماده-22---ترتیب-گردش-مدارک،-نقشه‌ها-و-ابلاغ-دستور-کارها)
- Art. 22 (د): the contractor prepares workshop drawings (نقشه‌های کارگاهی) and submits **three copies, one reproducible**. The consultant reviews, corrects and approves, returns one copy and keeps the reproducible one. — [same](https://edalatsara.com/rules/شرایط-عمومی-پیمان/ماده-22---ترتیب-گردش-مدارک،-نقشه‌ها-و-ابلاغ-دستور-کارها); [davoudabadi.ir](https://davoudabadi.ir/page/8064725/ماده-22-شرایط-عمومی-پیمان)
- Art. 22 (ه): as-built drawings (نقشه‌های چون‌ساخت) are prepared progressively as the consultant directs, in three copies, one reproducible, and are approved by the consultant. — [edalatsara.com](https://edalatsara.com/rules/شرایط-عمومی-پیمان/ماده-22---ترتیب-گردش-مدارک،-نقشه‌ها-و-ابلاغ-دستور-کارها)
- Art. 22 (ز): all approvals and instructions from the consultant are written. A verbal instruction binds the contractor only if confirmed in writing on request. The consultant copies the employer on all letters, drawings, instructions and minutes. — [same](https://edalatsara.com/rules/شرایط-عمومی-پیمان/ماده-22---ترتیب-گردش-مدارک،-نقشه‌ها-و-ابلاغ-دستور-کارها)
- Art. 22 (ح): before provisional handover (Art. 39), the contractor delivers commissioning, operation and maintenance manuals together with the as-built drawings, one copy reproducible. — [same](https://edalatsara.com/rules/شرایط-عمومی-پیمان/ماده-22---ترتیب-گردش-مدارک،-نقشه‌ها-و-ابلاغ-دستور-کارها)
- Special conditions supplement the general conditions and cannot contradict them, so review periods are usually set there. — [ekhtebar.ir](https://www.ekhtebar.ir/%d8%b4%d8%b1%d8%a7%db%8c%d8%b7-%d8%b9%d9%85%d9%88%d9%85%db%8c-%d9%88-%d8%ae%d8%b5%d9%88%d8%b5%db%8c-%d9%be%db%8c%d9%85%d8%a7%d9%86/)
- Consultant site-supervision and top-supervision scope (republished PBO text) includes:
  - «اظهار نظر در مورد نقشه‌های کارگاهی تهیه‌شده به وسیله پیمانکاران و ارسال گزارش به دستگاه نظارت عالیه»
  - «بررسی و اعلام نظر و تأیید نقشه‌های چون ساخت»
  - preliminary reporting of missing or defective drawings that could delay works.

  — [dogoharani.com](https://dogoharani.com/%D8%A2%D8%B4%D9%86%D8%A7%DB%8C%DB%8C-%D8%A8%D8%A7-%D8%B4%D8%B1%D8%AD-%D8%AE%D8%AF%D9%85%D8%A7%D8%AA-%D8%B9%D9%88%D8%A7%D9%85%D9%84-%D9%86%D8%B8%D8%A7%D8%B1%D8%AA-%DA%A9%D8%A7%D8%B1%DA%AF%D8%A7%D9%87/); [tarhvanezarat.com](https://www.tarhvanezarat.com/2024/06/15/%D8%B4%D8%B1%D8%AD-%D8%AE%D8%AF%D9%85%D8%A7%D8%AA-%D9%86%D8%B8%D8%A7%D8%B1%D8%AA-%DA%A9%D8%A7%D8%B1%DA%AF%D8%A7%D9%87%DB%8C/)
- Deemed approval in a consultant contract (کارفرما ↔ مشاور): if the employer does not respond in the set period, the consultant asks, and documents are deemed approved **15 days** after that request. — [shaghool.ir (quoted in search result)](https://shaghool.ir/downloadarea.php?id=437)
- The PBO "Design & Build" standard contract (قرارداد همسان طرح و ساخت) requires the engineer to respond "at the earliest practicable time", with no day count. — [cscmlaw.com](https://cscmlaw.com/sfc-cons/wes/pbo/db/)

### Inferences
- PAX's review workflow for Iranian public works should:
  - record the "number of copies / reproducible copy" requirement per submission, at least as a metadata field;
  - route every contractor submission through the consultant and copy the employer;
  - take the review period from the project's special conditions rather than a hard-coded value;
  - make as-built and O&M completeness a gate for provisional handover (تحویل موقت).
- Two levels of review are typical in public works (consultant site supervision → top supervision or employer). Workflows must support chained reviewers.

### Gaps
- No PBO publication titled «دستورالعمل تهیه نقشه‌های چون‌ساخت» was found. Whether one exists (and its number) is unverified.
- Official PBO PDFs (sama.mporg.ir / nezamfanni.ir) were not retrieved. The شرح خدمات texts above are secondary republications.
- Full text of Art. 39 (provisional handover) and Art. 42 (final handover) was not fetched in this pass.

## 3. Iranian EDMS / DCC software and how large EPCs do document control

### Takeaway
A local market of Iranian DCC/EDMS products exists, mostly small vendors with web-based or SharePoint- or BPMS-based tools. None publish prices. All centre on MDR → transmittal → comment and reply sheet → revision → reports. Large EPC and operator firms (for example, Petropars subsidiaries) run dedicated DCC and EDMS departments. Which platform they use is not public. Aconex and other Western SaaS are generally impractical due to sanctions (inference).

### Cited Findings
- **Faratahlilgaran Varjavand (فراتحلیل‌گران ورجاوند), DCC and EDMS**: the workflow starts from MDR entry, then transmittal generation with revision control. It prints transmittals in the project's approved format and has configurable status codes. — [varjavandco.com/dcc](https://www.varjavandco.com/dcc/); [varjavandco EDMS](http://www.varjavandco.com/%D9%86%D8%B1%D9%85-%D8%A7%D9%81%D8%B2%D8%A7%D8%B1-%D9%85%D8%AF%DB%8C%D8%B1%DB%8C%D8%AA-%D8%A7%D8%B3%D9%86%D8%A7%D8%AF-%D9%85%D9%87%D9%86%D8%AF%D8%B3%DB%8C/)
- **Pars BPMS, EDMS (on ProcessMaker)**:
  - MDR per project;
  - IDC (inter-discipline check) workflow;
  - Issue and transmittal;
  - comment sheet logged per transmittal, feeding the reply sheet;
  - revision and version control;
  - vendor (VDR) review with IDC;
  - real-time reports on mobile.

  No digital signature, Persian-calendar, secretariat or pricing information is published. — [parsbpms.com](https://parsbpms.com/products/EDMS-engineering-documentation-management-system)
- **Datatamin (دیتاتامین), DCC**: dynamic per-project document numbering, and control of the document production schedule with alerts. — [datatamin.ir](https://www.datatamin.ir/dc/%D9%86%D8%B1%D9%85-%D8%A7%D9%81%D8%B2%D8%A7%D8%B1-%DA%A9%D9%86%D8%AA%D8%B1%D9%84-%D9%85%D8%AF%D8%A7%D8%B1%DA%A9-%D9%85%D9%87%D9%86%D8%AF%D8%B3%DB%8C)
- **Projanco (پروجان), SharePoint-based**: registers incoming transmittals, converts them to outgoing ones, and versions the documents of each transmittal. — [projanco.com](http://www.projanco.com/engineering-documents-managment-system)
- **Ertebat Gostar Hamrahan (ارتباط گستر همراهان)**: an engineering document module inside a PMIS. — [hamrahnet.com](http://hamrahnet.com/main2/pmis/engineering-document-management/)
- Another introduction to an Iranian engineering-and-procurement DCC tool. — [nejatkhah.com](https://nejatkhah.com/%D9%85%D8%B7%D8%A7%D9%84%D8%A8-%DA%A9%D8%A7%D8%B1%D8%A8%D8%B1%D8%AF%DB%8C-%D8%A8%D8%B1%D9%86%D8%A7%D9%85%D9%87-%D8%B1%DB%8C%D8%B2%DB%8C-%D9%88-%DA%A9%D9%86%D8%AA%D8%B1%D9%84-%D9%BE%D8%B1%D9%88%DA%98/%D9%85%D8%B9%D8%B1%D9%81%DB%8C-%D9%86%D8%B1%D9%85-%D8%A7%D9%81%D8%B2%D8%A7%D8%B1-%D9%85%D8%AF%DB%8C%D8%B1%DB%8C%D8%AA-%D9%88-%DA%A9%D9%86%D8%AA%D8%B1%D9%84-%D9%85%D8%AF%D8%A7%D8%B1%DA%A9-%D8%AF%D8%B1/)
- Practitioners report that Excel remains the most common MDR tool. — [ali-mohammadi64.blogfa.com](https://ali-mohammadi64.blogfa.com/)
- Petropars Operation and Management Company lists an "EDMS Head" and a "Document Control Center" head. This comes from a third-party directory and is unverified. — [ZoomInfo](https://www.zoominfo.com/pic/petropars-operation-and-management-companypomc/348526489)
- MAPNA is US-sanctioned, which affects the use of foreign SaaS or vendors. — [Unearthed/Greenpeace](https://unearthed.greenpeace.org/2023/05/14/shell-iran-iraq-basrah-gas-company/); MAPNA profile: [Wikipedia](https://en.wikipedia.org/wiki/MAPNA_Group)

### Inferences
- Differentiators PAX can offer over local tools:
  - native Jalali dates;
  - transmittal-to-letter linkage with the secretariat;
  - legally robust e-approval (see section 4);
  - a unified MDR, VDRL and Final Data Book;
  - multi-party review chains (contractor → consultant → top supervision/employer);
  - Excel MDR import and export, which is essential given current Excel use.
- Large Iranian EPCs most likely use in-house or local systems, or legacy on-premise international products, rather than cloud SaaS such as Aconex. This is unverified.

### Gaps
- No public pricing for any Iranian DCC or EDMS product.
- No confirmation of which systems MAPNA, OIEC, Petropars, NIDC or Khatam al-Anbiya use. No evidence was found of Aconex use in Iran.
- Hamkaran System and Rahkaran (همکاران سیستم / راهکاران) or Sepidar engineering-document modules were not confirmed in this pass. Their general DMS and secretariat (اتوماسیون اداری) products exist, but no engineering-DCC module was verified.

## 4. Legal value of electronic signatures and documents; Jalali dates; secretariat letter numbering

### Takeaway
Iran's Electronic Commerce Law (قانون تجارت الکترونیکی) recognises electronic signatures. A "secure" (مطمئن) signature and record meeting Articles 10–11 carry strong evidentiary weight: only a forgery claim can be raised against them, not ordinary denial. The PKI is a governmental root CA (مرکز دولتی صدور گواهی الکترونیکی ریشه) with licensed intermediate CAs under the Article 32 by-law. An approval in PAX that relies only on a login click is an ordinary electronic signature. For stronger legal standing in Iran, it should be able to use a certificate from a licensed Iranian CA.

### Cited Findings
- Art. 10: a secure electronic signature must be:
  - unique to the signer;
  - identify the signer;
  - be created by the signer or under the signer's sole control;
  - be linked to the data message so that any change is detectable.

  Art. 11 defines a secure electronic record (a data message stored in a secure information system, accessible and understandable when needed). — [edalatsara.com](https://edalatsara.com/rules/قانون-تجارت-الکترونیکی/فصل-اول---امضاء-و-سابقه-الکترونیکی-مطمئن); [ekhtebar.ir](https://www.ekhtebar.ir/قانون-تجارت-الکترونیکی/)
- Commentary on Art. 15: denial and doubt can be raised only against ordinary electronic documents. Secure documents can be challenged only by a forgery claim. Where the law requires a signature, an electronic signature suffices (Arts. 6–7). — [wikihoghoogh.net, ماده ۱۵](https://wikihoghoogh.net/wiki/%D9%85%D8%A7%D8%AF%D9%87_15_%D9%82%D8%A7%D9%86%D9%88%D9%86_%D8%AA%D8%AC%D8%A7%D8%B1%D8%AA_%D8%A7%D9%84%DA%A9%D8%AA%D8%B1%D9%88%D9%86%DB%8C%DA%A9%DB%8C) (partly AI-generated description, so treat as secondary); [ekhtebar.ir](https://www.ekhtebar.ir/قانون-تجارت-الکترونیکی/)
- The Article 32 by-law establishes a governmental Root CA licensed by the policy council, and intermediate CAs licensed by a root. — [edalatsara.com, آیین‌نامه ماده ۳۲](https://edalatsara.com/rules/آیین-نامه-اجرایی-ماده-32-قانون-تجارت-الکترونیکی)
- Digital-signature certificates for government staff are issued with 1- or 2-year validity and a role "title" chosen at request. — [ekhtebar.ir guide](https://www.ekhtebar.ir/راهنمای-انتخاب-نوع-گواهی-درخواست-امضا/)
- Art. 22(ز) of the General Conditions of Contract requires written instructions and approvals. This is the hook for treating electronic approvals as "written", combined with the e-commerce law. — [edalatsara.com](https://edalatsara.com/rules/شرایط-عمومی-پیمان/ماده-22---ترتیب-گردش-مدارک،-نقشه‌ها-و-ابلاغ-دستور-کارها)
- An Iranian transmittal is described as an "engineering letter" («ترانسمیتال نامه‌ی مهندسی است») with its own number, date, sender and recipient. — [varjavandco.com/dcc](https://www.varjavandco.com/dcc/)

### Inferences
- PAX should do the following:
  - show and store Jalali dates on transmittals, comment sheets and MDR (with Gregorian for France and bilingual projects);
  - allow a transmittal to be linked to, or issued as, a secretariat letter with the secretariat's number (شماره نامه/دبیرخانه) and date;
  - keep a tamper-evident hash and audit trail per approval, which approximates the Art. 10 integrity condition;
  - plan an optional integration with an Iranian licensed CA certificate (PKCS#11 token) for "secure" signatures. This is a cost and security decision for the owner.

### Gaps
- Year of enactment was not confirmed from a fetched source. It is commonly cited as 1382 (2004), which is unverified here.
- No source was found on whether employers (NIOC, Tavanir, municipalities) formally accept e-signed drawing approvals, or on any national secretariat letter-numbering standard. Secretariat numbering appears to be organisation-specific. No source was found on mandatory Jalali dating on transmittals; it is near-universal in practice but unsourced.
