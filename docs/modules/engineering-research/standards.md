# Standards governing engineering document control and information management on capital projects (as of December 2026)

Method note: 16 web searches and page fetches. Two key PDFs (the UK BIM Framework Guidance Part C and the Syntec-Ingénierie VISA guide) were downloaded but could not be read here (compressed PDF, no text-extraction tool). Items marked **[training knowledge, not verified this session]** come from the researcher's background knowledge and must be checked against the purchased standard before being built as "compliance" claims. They sit under Inferences or Gaps, not Cited Findings.

## 1. ISO 19650-1/-2 and the UK National Annex: CDE states, status and revision codes, naming, MIDP/TIDP, review

### Takeaway
ISO 19650-1:2018 and -2:2018 are still the editions in force. Second editions (Parts 1, 2 and 3) are at DIS stage, with publication expected in late 2026 or 2027. A product should model a four-state CDE (WIP, Shared, Published, Archived), status codes S0 to S7, A/B/CR, and P/C revisions, all as metadata rather than in the file name. It should also support configurable naming fields, which the 2021 UK National Annex renamed.

### Cited Findings
- **Editions:** ISO/DIS 19650-1 (Edition 2) is in the enquiry phase and will replace ISO 19650-1:2018 — [ISO 89703](https://www.iso.org/standard/89703.html). DIN lists ISO/DIS 19650-2:2026 (draft dated 2026-02/04) — [DIN](https://www.din.de/en/getting-involved/standards-committees/nabau/wdc-beuth:din21:400102235).
- **Revision timing (sources conflict):** The project leader planned consultation in Feb–Apr 2026 and publication of revised Parts 1–3 in late 2026 — [Churcher, UNE slides](https://www.en.une.org/normalizacion_documentos/Revision-of-EN-ISO-19650---David-Churcher.pdf). Another source says the DIS went to public consultation on 10 March 2026, with final publication expected in 2027 — [Designing Buildings](https://www.designingbuildings.co.uk/wiki/Guide_to_ISO_19650_for_Architecture_Firms_(2026)).
- **Unified cycle in the draft:** The draft merges the delivery and operational processes into one 9-step information management cycle — [Designing Buildings](https://www.designingbuildings.co.uk/wiki/Guide_to_ISO_19650_for_Architecture_Firms_(2026)); [Graitec](https://graitec.com/it/blog/revisone-iso-19650-2026/).
- **Status codes in common UK use** (an implementation of the UK NA Table NA.1, as Autodesk Docs implements it) — [Autodesk Status Codes](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/files-naming-standard/Status_Codes.html):

  | Code | Meaning | CDE state | Revision type |
  |---|---|---|---|
  | S0 | Initial status | WIP | P (preliminary, with version) |
  | S1 | Suitable for coordination | Shared | P |
  | S2 | Suitable for information | Shared | P |
  | S3 | Suitable for review and comment | Shared | P |
  | S4 | Suitable for stage approval | Shared | P |
  | S5 | Withdrawn, no longer used | — | — |
  | S6 | Suitable for PIM authorization | Shared | P |
  | S7 | Suitable for AIM authorization | Shared | P |
  | A1…An | Authorized and accepted (n = stage) | Published | C |
  | B1…Bn | Partial sign-off with comments | Published | P |
  | CR | As-constructed record | Published, for AIM acceptance | C |

- **The NA table is the source:** UK BIM Framework Guidance Part C refers to "ISO 19650-2 Table NA.1 – Status codes for information containers within a CDE" — [UK BIM Framework Guidance Part C](https://www.ukbimframework.org/wp-content/uploads/2021/02/Guidance-Part-C_Facilitating-the-common-data-environment-workflow-and-technical-solutions_Edition-1.pdf). The table itself could not be extracted.
- **Revision pattern through the CDE:** A container in WIP carries P01.01 with status S0. It is shared as P01 with an S code. On publication it becomes C01 (contractual) with an A code — [CDE workflow slide](https://www.slideshare.net/slideshow/presentationp54560310iso19650inwebgispdf/259881755). NBS reads P02 with S4 as a provisional (preliminary) publication — [NBS support](https://support.thenbs.com/support/solutions/articles/7000055103).
- **Codes kept as metadata:** Under the UK NA, status and revision are attributes of the container, not part of its file name — [Symetri, ISO 19650 file naming update](https://www.symetri.co.uk/insights/blog/iso-19650-file-naming-update); [Designing Buildings, File naming conventions](https://www.designingbuildings.co.uk/wiki/File%20naming%20conventions).
- **Naming fields:** The legacy and UK convention is Project – Originator – Volume/System – Level/Location – Type – Role – Number. The 2021 UK NA renamed Volume/System to Functional breakdown, Level/Location to Spatial breakdown, Type to Form and Role to Discipline. Codes are project-defined: there are no ISO originator codes, and conventions such as ZZ/XX mean "all" or "not applicable". The project's information standard is the authority — [Symetri](https://www.symetri.co.uk/insights/blog/iso-19650-file-naming-update); [Viewpoint](https://www.viewpoint.com/blog/understanding-bim-in-the-uk-part-2-changes-in-the-uk-naming-convention-and-the-the-uk-annex); [CDBB National Annex guidance](https://www.cdbb.cam.ac.uk/files/national_annex_guidance.pdf).
- **Vendor extensions:** Status-code sets differ between sources. Some vendors list only S1–S4 and treat S6/S7 as extensions, so the code list must be configurable — [bimplus, status codes complexity](https://bimplus.co.uk/status-codes-why-complexity).

### Inferences
- The CDE states and transitions follow ISO 19650-1 §12 and ISO 19650-2 §5.6–5.7 **[training knowledge, not verified this session]**:
  - **WIP → Shared:** check, review and approve inside the task team, under the task team's own authority.
  - **Shared → Published:** the lead appointed party authorizes the container, then the appointing party reviews and accepts it at an information delivery milestone.
  - **Superseded or completed → Archived:** the journal of all transactions is kept.
  - **Rejection:** a rejected container returns to WIP with a new P revision.
- Each container should carry, as metadata, a revision (P01.01 → P01 → C01), a status (suitability) code and a classification. Uniclass 2015 is the usual classification in the UK **[training knowledge]**.
- **MIDP/TIDP** (ISO 19650-2 §5.4.2–5.4.4) **[training knowledge]**:
  - A **TIDP** is per task team. It lists each container with its name, title, level of information need, production duration, dependencies and delivery milestone.
  - The **MIDP** is the lead appointed party's aggregation of all TIDPs, with milestones aligned to the project's information delivery milestones.
  - Software should hold a "planned deliverable register" entity linked to the actual containers, so that planned-against-delivered can be tracked.
- **Appointing-party review and acceptance** is ISO 19650-2 §5.7.3–5.7.4 **[training knowledge]**. The review checks against the exchange information requirements (EIR) and the agreed standards, methods and procedures. The outcome is accepted, or rejected with reasons, and a rejected container goes back to the delivery team.
- **What BS 1192:2007+A2:2016 (withdrawn, replaced by the ISO 19650 series and the UK NA) still contributes** **[training knowledge]**:
  - the four-state CDE concept;
  - the field-based container naming (project–originator–volume–level–type–role–number);
  - standard type codes (DR drawing, M3 3D model, SP specification, RP report, SC schedule and so on);
  - role codes (A architect, S structural, M mechanical and so on);
  - the S/A/B/CR status family and the P/C revision family.

  Many non-UK EPC projects still specify "BS 1192 naming".

### Gaps
- The exact UK NA Table NA.1 wording and the NA clause numbers for field lengths (for example, 2–6 characters for project and originator, number of 4–6 digits) were not verified. The PDF could not be parsed.
- Whether the 2026 DIS changes CDE states or status semantics could not be confirmed.

## 2. ISO 9001:2015 §7.5: control of documented information

### Takeaway
§7.5 sets the generic baseline that a document control module must satisfy. ISO 9001:2015 (with Amendment 1:2024 on climate) is still current, and a revised ISO 9001 was expected around 2026. Its contents could not be verified in this session.

### Cited Findings
- No primary source was fetched in this session.

### Inferences (all [training knowledge, not verified this session])
- **§7.5.2 Creating and updating** requires:
  - identification and description (title, date, author, reference number);
  - format (language, software version, graphics) and medium (paper or electronic);
  - review and approval for suitability and adequacy.
- **§7.5.3.1** requires that information is available and suitable for use where and when needed, and adequately protected (confidentiality, improper use, loss of integrity).
- **§7.5.3.2** requires the organization to address, as applicable:
  - distribution, access (view only, or view and change), retrieval and use;
  - storage and preservation, including legibility;
  - control of changes (version control);
  - retention and disposition.
- **External origin:** documents of external origin that are needed for the QMS must be identified and controlled.
- **Evidence of conformity:** retained documented information kept as evidence of conformity must be protected from unintended alteration.
- **Obsolete documents:** these are not a separate clause in the 2015 edition (unlike 2008 §4.2.3g). In practice, "prevent unintended use of obsolete documents" is met through version control and access control.
- **Module features that follow from this:**
  - mandatory metadata;
  - approval workflow before issue;
  - controlled distribution and transmittals with acknowledgement;
  - role-based access;
  - immutable audit trail;
  - superseded marking with obsolete copies blocked or watermarked;
  - retention schedule and disposition log;
  - a register of external documents (standards, client specifications, vendor data).

### Gaps
- The status of the ISO 9001 revision (DIS in 2025, publication in 2026?) was not checked.

## 3. IEC 82045, IEC 61355 → IEC 81355, IEC/ISO 81346, ISO 7200, ISO 29845, ISO 10007

### Takeaway
IEC 61355-1:2008 (document kind classification, DCC) has been replaced by IEC 81355-1:2024. That edition moves to information kind classification codes (ICC), separates "information container" from "document", and includes a DCC-to-ICC conversion table. The other standards supply metadata, title-block and reference-designation rules.

### Cited Findings
- IEC 81355-1:2024 (Edition 1, 2024-12) cancels and replaces IEC 61355-1:2008 (Ed. 2) — [IEC webstore 68281](https://webstore.iec.ch/en/publication/68281); [ISO 83169](https://www.iso.org/standard/83169.html).
- IEC 81355-1:2024 introduces an information kind classification code (ICC) that replaces the DCC. It distinguishes the information container from the document, the latter being for human perception. It includes a DCC→ICC conversion table — [ISO 83169](https://www.iso.org/standard/83169.html); [DIN draft TOC (ICC tables in Annex B, DCC→ICC comparison in Annex D)](https://www.din.de/de/mitwirken/normenausschuesse/natg/veroeffentlichungen/wdc-beuth:din21:387686967/toc-3594328/download).
- The old DCC was three letters A1A2A3 with the prefix "&". A1 is the technical area (for example E electrical, M mechanical); A2A3 is the document kind — [Wikipedia IEC 61355](https://en.wikipedia.org/wiki/IEC_61355).

### Inferences ([training knowledge, not verified this session])
- **IEC 82045-1:2001 and -2:2004 (document management):**
  - **Part 1** defines the document lifecycle (prepared, approved, released, withdrawn), the separation of document identity from version and revision, and the principle that a released revision is never changed: a change creates a new revision.
  - **Part 2** defines a metadata reference model: identification, title, document kind, language, revision, status, dates, responsible organization, approver and so on.
  - Neither has been withdrawn as far as is known, but ISO/IEC 82045-5 was withdrawn.
- **IEC 81346-1:2022 (structuring principles and reference designations) and -2:2019 (classification of objects):**
  - The aspects are function `=`, product `-`, location `+` (and type `%`).
  - Tags and reference designations on documents should be stored as structured, multi-aspect identifiers.
  - Documents should be linkable to the objects they describe, so the software needs a document-to-tag many-to-many link.
- **ISO 7200:2004 (title block data fields):**
  - Mandatory fields: legal owner, identification number, title, approval person, creator, document type, date of issue.
  - Optional fields include revision index, sheet number, language, document status, classification, segment/sheet and similar.
  - The software can generate the title block from metadata.
- **ISO 29845:2011 (document types for technical documentation):** a hierarchical vocabulary of document types, usable as a controlled list.
- **ISO 10007:2017 (configuration management guidelines):** configuration identification, change control (request, evaluation, approval, implementation), status accounting and configuration audit. It supports baselines (a frozen set of document revisions at a milestone) and an impact analysis of change requests across linked documents.

### Gaps
- The current editions of IEC 82045 and whether any revision exists were not checked.
- The ICC code list in IEC 81355-1 was not available.

## 4. NORSOK Z-001, Z-018, CFIHOS, ISO 15926: oil and gas EPC handover

### Takeaway
NORSOK Z-001 requires as-built documentation for operation, available electronically. A 2025 revision went to public enquiry; whether it has been published is unconfirmed. CFIHOS (IOGP JIP36) is the de-facto data handover specification. It defines document types and metadata, tag and equipment classes, required properties per class, and a master tag register.

### Cited Findings
- **Z-001 Rev. 4 (1998):** its objective is to keep only the information necessary for safe, effective and rational operation, maintenance and modification. Annex A is the document index (design criteria, philosophies, system design reports, operation manuals). All information shall have as-built status and be available on electronic media. It refers to Z-018 (supplier's documentation of equipment), Z-003 (technical information flow), Z-DP-002 (coding systems) and Z-CR-002 (component identification) — [GlobalSpec Z-001](https://standards.globalspec.com/std/9966120/z-001); [Scribd excerpt](https://www.scribd.com/document/86493292/NORSOK-Z-001-Dcoument-Content-Guide-2).
- **Z-001 2025:** a NORSOK Z-001:2025 edition is listed, and its draft went to public enquiry (comments by 7 Aug 2025) together with Z-004 — [standard.no Z-001 2025](https://online.standard.no/norsok-z-001-2025); [standard.no news](https://standard.no/en/news/norsok-z-001-and-norsok-z-004-are-revised-and-on-public-enquiry) (the news page returned 404 when fetched).
- **CFIHOS governance and versions:** CFIHOS started in 2012 under USPI. Governance moved to IOGP in 2020 as JIP36 — [Hexagon CFIHOS](https://hexagonppm.com/about/compliance/cfihos); [oilit](https://oilit.com/HTML_Articles/2019_3_10.php). Version 2.0 was planned for Q3 2023 — [oilit 2022](https://oilit.com/HTML_Articles/2022_6_17.php). The JIP36 site refers to "CFIHOS standard v2.0", and POSC Caesar hosts the CFIHOS RDL v2.0 — [jip36-cfihos.org](https://www.jip36-cfihos.org/); [POSC Caesar CFIHOS v2.0](https://posccaesar.org/cfihos/v2.0/CFIHOS-00000071).
- **CFIHOS deliverables:**
  - document types and metadata;
  - tag and equipment classes;
  - data requirements per tag and equipment class;
  - required document types per class;
  - information requirements specification.

  Sources: [CFIHOS–MIMOSA 2021](https://www.mimosa.org/wp-content/uploads/presentations/2021/04/cfihos-overview/CFIHOS-Mimosa-meeting-March-2021.pdf); [CFIHOS document types (kraken)](https://cfihos.kraken.im/document-types/information-requirements-specification).
- **Contractor obligations under CFIHOS:** the contractor delivers a master tag register (complete tag list), data templates, and review and revision procedures — [habr](https://habr.com/ru/post/534052). Handover topics include tagging requirements, tag associations and CFIHOS conformance — [AVEVA 2022](https://cdn.osisoft.com/osi/presentations/2022-AVEVA-Amsterdam/UC22EU-D3E1010-AVEVA-Parvin-AIM-Complying-with-a-CFIHOS-Handover.pdf).

### Inferences
- The module should keep:
  - a tag register linked many-to-many with documents;
  - a document-type master that carries CFIHOS codes;
  - class-driven required properties and required documents per tag;
  - an export of the CFIHOS handover CSV set (tag, equipment, document, doc-to-tag references).

  CFIHOS publishes its data model as CSV/Excel templates **[training knowledge]**.
- ISO 15926 (lifecycle data integration, with its reference data library at POSC Caesar) is relevant mainly as the semantic basis of the CFIHOS RDL. A document module does not need to implement ISO 15926 directly **[inference]**.
- NORSOK Z-018 (supplier documentation of equipment) defines vendor data requirement codes. The vendor document register (VDRL/SDRL) with required document codes per purchase order is a core EPC feature **[training knowledge]**.

### Gaps
- The CFIHOS v2.x release date and exact content were not confirmed. The JIP36 site is inconsistent between 1.5.1 and 2.0.
- The publication status of Z-001:2025 was not confirmed.
- The edition and content of Z-018 were not checked.

## 5. Other guides, and the legal value of e-records and e-signatures (France/EU, Iran)

### Takeaway
For legal value, Iranian law gives "secure" electronic signatures (Article 10 conditions) a privileged evidentiary status. In the EU and France, eIDAS (as amended by eIDAS 2) applies. A module should support at least the advanced level of signature (signer-unique, tamper-evident binding) plus an audit trail. Qualified signatures should be available through a provider where the contract demands them.

### Cited Findings
- **Iran Electronic Commerce Law (adopted 17 Oct 2003), Article 10:** a secure electronic signature must:
  - be unique to the signatory;
  - identify the signatory;
  - be made by the signatory or under their sole intention;
  - be attached to the data message so that any change to the message can be detected.

  Source: [WIPO Lex text](https://www.wipo.int/wipolex/en/legislation/details/7711).
- **Iran, evidentiary weight (commentary):** under Article 15, the validity of secure records and signatures can be challenged only by a claim of forgery or by proof of invalidity, and secure data messages are treated like official documents. Sources date entry into force differently (Oct 2003 or Jan 2004) — [DEESLR journal](https://journals.sas.ac.uk/deeslr/article/download/1969/1906/); [MPRA 8502](https://mpra.ub.uni-muenchen.de/8502/1/MPRA_paper_8502.pdf).

### Inferences ([training knowledge, not verified this session])
- **EU/France:**
  - eIDAS Regulation (EU) 910/2014, amended by (EU) 2024/1183 (eIDAS 2, EU Digital Identity Wallet), defines simple, advanced (AdES) and qualified (QES) electronic signatures. Only a QES is automatically equivalent to a handwritten signature.
  - French Civil Code arts. 1366–1367 and Décret 2017-1416 presume reliability for qualified signatures.
  - For long-term archiving, NF Z42-013 / ISO 14641 (electronic archiving systems) is the French reference.
- **Other guides:**
  - ISO 15489-1:2016 (records management) is the general records standard.
  - CII and AACE treat document control as part of project controls but publish no code schemes.
  - PMI (PMBOK 7) covers configuration and change control only at principle level.

### Gaps
- No primary eIDAS or Code civil text was fetched.
- The Iranian amendments or regulations on certification authorities (e.g. the root CA regulations) were not checked.
- No AACE or CII document-control specifics were found.

## 6. France: VISA (loi MOP / CCP), CCAG Travaux 2021 art. 29, DOE, DIUO

### Takeaway
CCAG Travaux 2021 art. 29 gives the maître d'œuvre **15 days** to issue the visa on contractor execution documents. If the documents are insufficient, the contractor has the same 15 days to correct them. Works on an element may not start before a favourable visa on all the documents it needs, unless an ordre de service allows it. The VSO/VAO/REF codes are professional practice, not text in the CCAG.

### Cited Findings
- **CCAG Travaux 2021** (arrêté of 30 March 2021), art. 29 — [Légifrance JORFARTI000043310483](https://www.legifrance.gouv.fr/jorf/article_jo/JORFARTI000043310483):
  - **§29.1.1:** the titulaire prepares plans, calculation notes and detailed studies. It carries out the site surveys and reports errors in the owner's documents in writing. It passes the information needed for the DIUO to the maître d'œuvre and the SPS coordinator.
  - **§29.1.2:** plans are dimensioned and fully define shapes, finishes and reinforcement.
  - **§29.1.3:** the documents are subject to the MOE's visa, and the MOE may also request avant-métrés. The visa does not relieve the titulaire of its own responsibility.
  - **§29.1.4:** every document is dated, identified and authenticated by the titulaire. Electronic documents must be secure, identifiable and interoperable with the software named in the contract. Paper documents are supplied in 3 copies, one of them reproducible.
  - **§29.1.5:** the visa period is 15 days. If documents are insufficient, the MOE notifies the titulaire, which has the same period to complete them. No work on an element starts before a favourable visa on all its documents, unless an express ordre de service allows it. The works are executed per the visaed documents.
  - **Silence:** no deemed approval on MOE silence is stated.
  - **§29.2:** governs documents the MOE itself supplies.
- **CCAG art. 40:** governs documents handed over after execution, including the DOE, and refers back to the art. 29.1 documents — [code-commande-publique.com](https://www.code-commande-publique.com/ccag-travaux-2021-article-29/).
- **Caution:** marche-public.fr shows 2009-era wording; use Légifrance for the 2021 text — [marche-public.fr](https://www.marche-public.fr/CCAG-travaux/29-etudes-execution.htm).
- **VISA as a MOP mission element:** VISA is an element of the MOP mission (loi 85-704, now codified in the Code de la commande publique). In it, the MOE checks that the contractor's execution studies conform to the design project, and issues a visa if so. The visa does not discharge the contractor's responsibility — [Syntec-Ingénierie VISA guide (2008)](https://www.syntec-ingenierie.fr/app/uploads/2008/01/2008-05-01-Guide-Metier-projet_mission_visa_exe_synt.pdf); [Légifrance loi MOP](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000728300/).

### Inferences ([training knowledge, not verified this session])
- **Visa codes in common use:**
  - VSO: visa sans observation;
  - VAO: visa avec observations, where works may proceed once the observations are incorporated;
  - VAO-B / "avec observations bloquantes": the document must be resubmitted;
  - REF: refusé;
  - often also HM (hors mission) or "Sans objet".

  These codes come from MOE practice and project charters (cahiers de procédure / charte de synthèse), not from the CCAG. They map closely to the ISO A / B / rejected logic.
- **Visa scope:** under the CCP, the VISA element covers conformity with the project, not detailed recalculation.
- **Synthèse:** synthesis (spatial coordination) is a separate mission (EXE/SYN). The OPC handles scheduling of document circulation.
- **DOE (dossier des ouvrages exécutés):** as-built plans, technical notices, product data sheets and maintenance instructions, handed over at or before reception (CCAG art. 40). It is often a condition for releasing the final account or retention.
- **DIUO (dossier d'intervention ultérieure sur l'ouvrage):** compiled by the SPS coordinator (Code du travail L4532-16, R4532-95 to -98), with contributions from contractors (see §29.1.1). It is handed to the owner at reception.
- **Controlled document numbering in France:** often follows a project "charte de codification" (phase–lot–émetteur–type–niveau–numéro–indice), with revision indices A, B, C.
- **Module requirements that follow:**
  - a configurable visa code list with a "blocks works" flag;
  - a 15-day SLA by default (configurable per contract), and a separate 15-day resubmission timer for the contractor;
  - authentication or e-signature of the submitter;
  - a dedicated DOE/DIUO handover package with completeness checks.

### Gaps
- The text of CCAG art. 40 (DOE timing and number of copies) was not fetched.
- No authoritative source defining VSO/VAO/REF was found. The Syntec guide PDF was unreadable here.
- The amendments to the CCAG in December 2022 / 2023 were not checked against art. 29.
