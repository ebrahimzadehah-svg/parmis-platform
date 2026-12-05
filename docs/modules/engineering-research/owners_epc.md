# Owner requirements and EPC practice for engineering document control (as of 2026)

Scope note: the richest *verifiable* primary sources found online are the Saudi government EXPRO "National Manual for Projects Management" procedures (public PDFs; Aramco-style, written for Saudi government capital projects, explicitly naming Aconex/Assai/BlueCielo as the ECMS). Proprietary owner standards (Saudi Aramco SAEP/SAES, Shell DEP, ADNOC, Equinor TR, TotalEnergies GS, BP GP/ETP, Petronas PTS) are paywalled/licensed; only fragments on Scribd/PDFCoffee were found and could not be verified as current. Where a claim rests on those fragments it is flagged. "Owner requirement" = written in an owner/authority procedure; "practice" = practitioner/vendor sources.

## 1. Document numbering schemes

### Takeaway
Owners impose a fixed, faceted number: project + contract/originator + location/area/unit + discipline + document type + sequence (sheet and revision kept OUTSIDE the number). EXPRO is a fully specified public example; NORSOK Z-DP-002 is the Norwegian (Equinor-heritage) public example.

### Cited Findings
- EXPRO (Saudi) owner requirement, EPM-KR0-PR-000002: document number = 7 elements: Project Number (11 chars) – Contract Code (1) – Organization Code (3) – Location Code (6) – Discipline Code (3) – Document Type Code (2) – Sequence (6, system-generated). Example `17MOHG00001-1-100-250MAT-0QA-PR-000001` — [EXPRO Project Standard Document Numbering Procedure](https://expro.gov.sa/api/uploads/Project%20Standard%20Document%20Numbering%20Procedure.pdf)
- EXPRO: Project Number itself = Budget Year (2) + Organization (3) + Sector (1) + Sequence (5), e.g. `17MOHG00001`; Contract Code splits a project into main contracts (1 = Engineering, 2 = Construction, 3 = O&M in the example); contractor organization code = contract code + "00" (100, 200, 300) — same source
- EXPRO: Discipline code is 3 chars = function / discipline / sub-discipline (e.g. `0QA` = General / Quality / Quality Assurance); discipline and document-type code lists are centrally owned by the authority and projects must request new codes; location codes are defined by the project team (e.g. `250MAT` = floor 2, room 50, maternity stream) — same source
- EXPRO: sequence number is "system generated … driven by the combination of the preceding elements"; i.e. sequence is per facet-combination, allocated only by document control in the ECMS — same source
- EXPRO: correspondence has its own scheme: Project – Contract – Organization – Correspondence Type (2, e.g. LT = Letter) – Sequence (6); correspondence is never revised, a correction gets a new number — same source
- EXPRO: externally-sourced documents (owner/authority standards) get a project number AND keep their original number in an "Alternative Reference Number" field, with the source revision mirrored — same source
- EXPRO: revision is NOT part of the document number; electronic file name = number + "_" + revision, no title in the filename, e.g. `17MOHG00001-1-EPM-250MAT-EQ-PR-000001_00A` — [EXPRO Project Document Management Procedure EPM-KR0-PR-000001 Rev 003 (2021)](https://expro.gov.sa/api/uploads/Project%20Document%20Management%20Procedure.pdf)
- EXPRO: numbers are reserved as placeholders before the document exists (status "Not Started", revision shown as "-") with planned submission date and author, so open placeholders can be reported — both EXPRO sources above
- NORSOK Z-DP-002 (Norwegian coding system, Rev. 3, 1996, still the listed edition): `ZZZZ-ZZZZZ-A-NNNN` = project/facility (≤4) – originator (≤5, should be the Achilles supplier code) – discipline (1 letter) – sequence (from 0001 per originator+discipline, no embedded meaning); originator code never changes even if responsibility moves; revision 2-digit starting 01 — [NORSOK Z-DP-002 copy on PDFCoffee](https://pdfcoffee.com/norsok-z-002-dp-norwegian-coding-system-pdf-free.html); edition per [Standard Norge](https://online.standard.no/en/norsok-z-dp-002-1996)
- NORSOK Z-DP-002 also defines revision, status and acceptance codes (acceptance codes apply to supplier documents sent for review) in an annex; the annex text could not be retrieved — [Scribd Z-DP-002r2](https://www.scribd.com/document/885877631/Z-DP-002r2), [academia.edu](https://www.academia.edu/51050308/NORSOK_Design_principles_coding_system_top)
- Saudi Aramco SAEP-334 governs retrieval, certification and submittal of Saudi Aramco engineering and vendor drawings; drawing title blocks must show whether Aramco review is "Required"; review required for all "Key Drawings" (third-party copies 2009–2016, currency unverified) — [kupdf SAEP-334](https://kupdf.net/download/saep-334_5cb10a77e2b6f5323291cf42_pdf), [idoc.tips SAEP-334](https://idoc.tips/saep-334-pdf-free.html)
- Saudi Aramco SAEP-122 "Project Records" (copy dated 29 June 2015, PMOD): record books/binders, vendor drawings filed numerically, check-list of records (data sheets, equipment inspection schedules, hydrotest records) to include in Record Books — [Scribd SAEP-122](https://www.scribd.com/document/424286351/SAEP-122-Project-Records-pdf)

### Inferences
- A platform should model the number as a configurable ordered list of facets (each facet = code list + length + owner of the list: authority/owner/project), with sequence auto-allocated per facet-combination, number reservation (placeholder) and a separate "alternative/client/vendor number" field — because the same document typically carries an EPC number, an owner number and a vendor number.
- Revision and sheet must be separate attributes, never baked into the number.

### Gaps
- Exact Saudi Aramco, ADNOC, Shell (DEP), TotalEnergies (GS), BP (GP), Petronas (PTS) and Equinor (TR) numbering structures could not be read from authoritative sources (licensed documents). The commonly cited pattern "Project-Originator-Area/Unit-Discipline-DocType-Sequence-Sheet" is consistent with EXPRO and NORSOK but not verified per owner.
- Iranian owners (NIOC/IPS, NPC) and Iranian EPCs (MAPNA, OIEC, Petropars): no public procedure found in this pass.

## 2. Revision scheme, purpose-of-issue (reason for issue) and review/status codes

### Takeaway
Two code families must be kept apart: (a) purpose/reason-for-issue on the transmittal and revision block (IFR, IFA, IFD, IFC, IFP…), and (b) the reviewer's returned status code (Code 1–4 or A–E). EXPRO publishes both, and they match the common Aramco-region practice.

### Cited Findings
- EXPRO revision rule: 3-char revision; pre-approval issues are alpha `00A, 00B…` (For Information / For Review); approval/use issues are numeric `000, 001…` (For Action / For Approval / For Use); first issue must be 00A or 000; subcontract (vendor) documents start at 001; letters I and O are skipped (00H→00J, 00N→00P) — [EXPRO Numbering Procedure](https://expro.gov.sa/api/uploads/Project%20Standard%20Document%20Numbering%20Procedure.pdf)
- EXPRO: "For Information" documents need no comments and must not be used for tendering, purchasing or construction — [EXPRO Document Management Procedure](https://expro.gov.sa/api/uploads/Project%20Document%20Management%20Procedure.pdf)
- EXPRO transmittal "Reason for Issue" list: Issued for Approval, Action, Construction, Design, Estimating, Handover, Information, Purchase, Quotation, Review, Tender, Use; plus "Cancelled" (watermarked, ***Cancelled*** appended to title) — [EXPRO Numbering Procedure](https://expro.gov.sa/api/uploads/Project%20Standard%20Document%20Numbering%20Procedure.pdf)
- EXPRO control-point definitions: IFR (submitted for review), IFA (submitted for approval), IFD (may be used for design), IFC (approved, may be used for construction), IFF (fabrication), IFH (HAZOP), IFP (purchase) — [EXPRO Project Engineering Tracking Procedure EPM-KPC-PR-000005](https://expro.gov.sa/api/uploads/Project%20Engineering%20Tracking%20Procedure.pdf)
- EXPRO document status list, verbatim codes: **Internal review outcome** — Code 1 Work May Proceed; Code 2 Work May Proceed, Incorporate Comments; Code 3 Work May Not Proceed, Incorporate Comments & Resubmit; Code 4 Work May Proceed, Review Not Required. **Formal review outcome** — Code A Reviewed, Work may Proceed; Code B Reviewed with Comments, Revise & Resubmit, Work may Proceed; Code C Objection – Revise and resubmit, Work may not Proceed; Code D Rejected – Revise and resubmit, Work may not Proceed; Code E Review Not Required, Work may Proceed. Other lifecycle statuses: Not Started, Draft, For Internal Review, Under Review, Issued, Approved, Not Approved, Open, Closed, Superseded, Archived, Destroyed — [EXPRO Numbering Procedure](https://expro.gov.sa/api/uploads/Project%20Standard%20Document%20Numbering%20Procedure.pdf)
- EXPRO vendor-print codes: Code 1 Reviewed/work may proceed; Code 2 Reviewed with comments/work may proceed subject to incorporation; Code 3 Revise and resubmit/work may not proceed; Code 4 Review not required/work may proceed; disciplines may flag "critical" vendor prints for priority review — [EXPRO Engineering Tracking Procedure](https://expro.gov.sa/api/uploads/Project%20Engineering%20Tracking%20Procedure.pdf)
- EXPRO superseding: status set to "Superseded", title gets "***Superseded by <new number>***", file watermarked "Superseded" — [EXPRO Numbering Procedure](https://expro.gov.sa/api/uploads/Project%20Standard%20Document%20Numbering%20Procedure.pdf)
- Practice: A/1 Approved; B/2 Approved with comments (proceed, incorporate, resubmit); C/3 Revise & resubmit (no work); D/4 Rejected; labels vary by contract ("Reviewed – no exceptions taken") — [Contrat.io review codes](https://contrat.io/blog/document-review-codes-explained-a-b-c-d-response-codes). Note conflict: EXPRO uses Code 4 = "review not required", not "rejected".
- Practice conflict: letter/number mapping is not uniform across projects; one EPC vendor-document example labels both Code 2 and Code 3 "approved as noted"; one EPC procedure forbids designing with vendor prints coded "less than Code 3" (i.e. that scheme's numbering runs the other way) — [search summary of paktechpoint / BHEL tender](https://paktechpoint.com/overview-of-epc-company-deliverables-for-engineering-contractor-design/), [BHEL EPC GTR](https://tenders.bhel.com/sites/default/files/pe-ts-434-160-a101_part2-1559821091.pdf)
- A construction QA/QC plan example: Code 1 Approved; Code 2 Approved with minor comments (proceed after revision); Code 3 Major comments (stop until resubmission); Code 4 Reference/information only — [Scribd QAC-PLN-0001](https://www.scribd.com/document/508845817/QAC-PLN-0001) (garbled extract; verify)
- ADNOC Hail & Ghasha (Saipem package) document-control/review procedure 1-CF0000-59-PRO-0006 shows issue codes IFR, IFA, IFU in its revision summary and a vendor→contractor→company cycle with response codes ("in case of CONTRACTOR response code A, VENDOR shall update the document") — search-result snippet only; host unreachable for fetch — [reference URL](https://justrite-elynox-bootcamp.pages.dev/Reference-Examples/Q-32855---Saipem-Hail--and--Ghasha/RFQ-Files/Reference-documents/1-CF0000-59-PRO-0006-00_04)
- ISO 19650 style alternative (buildings/infrastructure): revisions P01, P02 (preliminary) then C01, C02 (contractual), with suitability codes S0–S5, A, B — [Contrat.io](https://contrat.io/blog/document-review-codes-explained-a-b-c-d-response-codes); Rail Baltica's numbering procedure has a "Suitability Status" section — [RBGL-DMT-PRC-Z-00001](https://www.railbaltica.org/wp-content/uploads/2024/02/RBGL-DMT-PRC-Z-00001.pdf)

### Inferences
- Store code sets as per-contract configuration (code, label, "work may proceed" boolean, "resubmission required" boolean, "counts as approved" boolean, weight for quality KPI). The proceed/resubmit flags, not the code letter, should drive workflow, because the same letter means different things on different contracts.
- Keep "reason for issue" (outbound intent) separate from "review status" (inbound verdict) and from "revision".
- Support two scheme families out of the box: oil & gas (alpha pre-approval → numeric from IFC/IFU) and ISO 19650 (P/C revisions + S/A/B suitability).

### Gaps
- Verbatim Saudi Aramco, Shell, ADNOC, Equinor, TotalEnergies, BP, Petronas review-code tables not retrieved. NORSOK acceptance codes annex not retrieved.

## 3. Review turnaround times and review workflow

### Takeaway
Contracts typically fix an owner review window (10 business days is the most common in public EPC forms) with "deemed approved if silent" and a contractor resubmission window; owner review never transfers design liability.

### Cited Findings
- Public EPC agreements: drawings not addressed within a ten-day window are deemed accepted for procurement/construction ([SEC dex101](https://www.sec.gov/Archives/edgar/data/1010775/000119312509226432/dex101.htm)); ten Business Days then deemed approved; owner review does not relieve contractor of design responsibility ([SEC dex1051](https://www.sec.gov/Archives/edgar/data/1223112/000119312511086287/dex1051.htm)); 2023 RFP EPC form: owner has 10 Business Days ([Appendix I EPC Form](https://assets.ctfassets.net/416ywc1laqmd/G6vO0zn1OozpZIiOhevE9/ab1389103a57e97f7cea668628ac3a30/Appendix_I_-_EPC_Form_Agreement.pdf))
- Sample clauses: owner response in eight Business Days ([LawInsider owner review](https://www.lawinsider.com/clause/owner-review)); contractor resubmits within ten Business Days of comments ([LawInsider review by owner](https://www.lawinsider.com/clause/review-by-owner)); 30 days for a commissioning plan ([ContractsCounsel](https://www.contractscounsel.com/t/us/epc-agreement))
- Rail Baltica change-impact review: 10 working days (change management, not document review) — [RBDG-MAN-011-0103](https://www.railbaltica.org/wp-content/uploads/2021/06/RBDG-MAN-011-0103_ChangeManagementProcedure.pdf)
- EXPRO: transmittal carries a "Response required date"; the IDR (inter-department review) workflow records reviewer names and review due date; review is electronic (track changes / ECMS markup) and all comment records are retained as evidence — [EXPRO Document Management Procedure](https://expro.gov.sa/api/uploads/Project%20Document%20Management%20Procedure.pdf)
- EXPRO: digital signatures with certificates from a licensed authentication provider are preferred; wet-signed originals filed in a hard-copy library — same source

### Inferences
- Model: per-contract/per-document-type review period (business days, owner's calendar), due date computed at transmittal receipt, "deemed approved on silence" as an optional contract flag, and a separate resubmission period for the contractor. This gives "ball-in-court" (whose turn) for free.

### Gaps
- Owner-specific numbers (e.g. Aramco/ADNOC 10/14/21-day windows often quoted by practitioners) were not verified in a primary source.

## 4. Transmittal contents, registers (MDR/ECMS metadata) and distribution

### Takeaway
EXPRO gives a concrete minimum: ECMS functions, ~20 mandatory metadata fields (an MDR schema) and transmittal fields; distribution is a matrix per department × document type.

### Cited Findings
- ECMS minimum functions: auto numbering, version control, metadata, advanced search, workflow, transmittal generation, user access control, security levels, electronic review markup, reporting — [EXPRO Document Management Procedure](https://expro.gov.sa/api/uploads/Project%20Document%20Management%20Procedure.pdf)
- Mandatory register fields: Contract Code, Document Number (auto), Revision, Title, Reason for Issue, Document Status, Organization Code, Location, Discipline, Document Type, Revision Date, Date Received by Document Management, Scheduled Completion Date, Date Action Complete, Alternate Reference No, Reference Documents, Comments (e.g. changes between revisions), Record Retention Code, **Handover Index ID** (links the document to a section of the handover book) — same source
- Electronic transmittal must show: transmittal number, issue date, recipients, reason for issue, response required date, subject, per-document number/revision/title/status, comments/instructions; transmittal number auto-generated and tracked in the register; incoming transmittal number recorded against the specific document revision received; transmittals requiring acknowledgement are returned signed/dated — same source
- Exchange format: PDF (vector, text-searchable) as current version, native file kept as the earlier version of the same revision; CAD exchanged natively only at milestones, bound with all Xrefs (eTransmit), zip named as the drawing number — same source
- Distribution matrix "shall be defined for each department and document type" for Information, Review and Approval; missing matrices cause delays — same source (template EPM-KR0-TP-000006)
- Confidential documents: restricted to signatories of an NDA/confidentiality deed — same source
- Practice: transmittal routing in oil & gas runs through operator, engineering contractor and any subcontractor with review authority — [Kissflow](https://kissflow.com/solutions/energy/document-control-oil-gas/)
- Example MDR/drawing tracking columns in EXPRO tracker sample: client drawing no., internal no., planned/forecast/actual IFA and IFC dates, budget hours, % complete, earned hours — [EXPRO Engineering Tracking Procedure](https://expro.gov.sa/api/uploads/Project%20Engineering%20Tracking%20Procedure.pdf)

### Inferences
- MDR row = document identity (facets), planning (planned/forecast/actual per control point), status (reason for issue, last review code, ball-in-court), progress (weight, earned %), links (handover index, retention code, references, vendor PO).

### Gaps
- Bechtel/Fluor/Technip/Saipem/Worley/Samsung E&A/Hyundai E&C internal MDR templates are not public; none retrieved.

## 5. Progress measurement (rules of credit) and KPIs

### Takeaway
Progress is earned per deliverable by fixed control-point weights (step method). EXPRO publishes standard tables and a quality KPI that weights review codes.

### Cited Findings
- EXPRO standard control points (cumulative %): Drawing type 1 — Start 5, IFR 20, IFA 30, IFH 50, IFD 60, IFC 80, Database complete 90, Revisions complete 100. Drawing type 2 — Start 5, IFR 30, IFA 50, IFH 70, IFD 90, Revisions 100. Specification — Start 5, IFR 40, IFA 50, IFD/IFQ 70, IFC/IFP 90, Revisions 100. Calculation — Start 5, IFR 30, IFA/IFQ 50, IFP/IFC 90, Vendor Print Code 1/4 100. Datasheet — Start 5, IFA/IFQ 50, IFD/IFP 90, Vendor print Code 1/4 100. Material requisition — Start 5, IFR 30, MRQ 60, MRP 90, MR revisions 100. Lists — same as drawing type 1. Vendor print review (own discipline, by PO) — start 5, critical VPs Code 2/3 35, all VPs Code 2/3 70, all VPs Code 1/4 90, supplier completion confirmed 100. "If no applicable database, IFC is 90%." Step method: no credit between control points — [EXPRO Engineering Tracking Procedure](https://expro.gov.sa/api/uploads/Project%20Engineering%20Tracking%20Procedure.pdf)
- EXPRO Quality Performance KPI: QP = Σ(first-submission code weight)/deliverables reviewed, with Code 1 = 1.0, Code 2 = 0.83, Code 3 = 0.5, Code 4 excluded; recorded at each control-point submission — same source. Other metrics: JHP/performance factor = earned ÷ actual hours (good ≥1.0), SPI, earned/spent/schedule % complete; disciplines reserve 5–10% budget hours for unplanned deliverables — same source
- Other published splits: 70/20/10 (first issue/approval/final) on a Persian-language slide; Paradip refinery EPCM uses AFP/AFD/AFC stage weights × (n/N) — [search summary, Scribd/SlideShare](https://www.scribd.com/doc/306976950/Progress-Measurement), [EIL Planning Manual](https://www.scribd.com/document/426512376/EIL-Planning-Manual); weights are project-specific
- Practitioner view: progress should be earned in the controlled MDR and imported into P6, not judged — [LinkedIn post](https://in.linkedin.com/in/pmk1963) (opinion)
- EXPRO: document control department must report its own KPIs — [EXPRO Document Management Procedure](https://expro.gov.sa/api/uploads/Project%20Document%20Management%20Procedure.pdf)

### Inferences
- KPIs to implement: review turnaround (actual vs contractual, per party = ball-in-court), overdue reviews, cycles per document to approval, first-time-right (share of first submissions coded 1/A, or EXPRO QP), open comments age, open placeholders past planned date, IFC on time %, vendor documents overdue per PO.

### Gaps
- No public benchmark values for "average cycles" or first-time-right rates at major EPCs were found.

## 6. Comment resolution, inter-discipline check (IDC), vendor data

### Takeaway
CRS is a per-comment log where only the reviewer closes; IDC is a parallel squad check before external issue; vendor print review is tracked per PO with criticality.

### Cited Findings
- CRS columns: permanent comment ID, document no. + revision, location (section/sheet/detail), discipline, comment (verifiable requirement), author response, response code, status, raised date, closed date and closer; plus category, criticality, raised-by. Response codes: Accepted / Accepted with comment / Rejected (with justification, escalate) / Clarification needed. Statuses: Open → Answered → In discussion → Closed. Rules: only reviewer closes; open comments carry forward to next revision with original ID; one issue per row. 7 steps: submission, review, consolidation (lead/DC merges, flags duplicates/conflicts), response, resolution, verification, close-out — [Contrat.io CRS](https://contrat.io/blog/what-is-a-comment-resolution-sheet-crs-definition-process-example) (vendor blog = practice, not owner requirement)
- IDC (squad check): custodian discipline circulates in parallel to other disciplines; owning discipline closes comment and commenting discipline confirms before finalization — [Pathnovo IDC](https://pathnovo.com/standards/idc-inter-discipline-check), [Armeta glossary](https://www.armeta.ai/resources/glossary/interdisciplinary-check-idc-squad-check/), [LinkedIn – Importance of IDC](https://www.linkedin.com/pulse/importance-inter-discipline-check-john-kingsley)
- EXPRO IDR (inter-department review) procedure EPM-KR0-PR-000003 is the owner-side equivalent; originator decides after review whether further development is needed or issue for use — [EXPRO Document Management Procedure](https://expro.gov.sa/api/uploads/Project%20Document%20Management%20Procedure.pdf)
- Vendor documents: subcontract/vendor revisions start at 001 (EXPRO); vendor print review earned by PO; "critical" prints prioritized; design must incorporate vendor data before final credit ("Vendor Print Code 1/4 implies all relevant data … included in the design") — EXPRO sources above. Supplier document numbers tied to an SDR (Supplier Data Requirements) code from the PO in one 2004 procedure — [Scribd KE01 procedure](https://www.scribd.com/document/479065532/KE01-00-000-AK-A-PR-0676). Main contractor issues vendor document numbers — [Scribd numbering procedure](https://www.scribd.com/document/671957219/Engineering-Document-Numbering-Procedure). Equinor prefers EqHub for standard-equipment documentation — search finding, [Equinor suppliers](https://scm.equinor.com/Suppliers/)

### Gaps
- No verified VDRL column template from a major EPC; no public "hold point on drawing" (HOLD clouds) rules found in this pass.

## 7. Site control, superseded drawings, as-built and handover

### Takeaway
Owner procedures require superseded marking, removal of obsolete hard copies, and tagging every document to a handover-book section; as-built is a red-line → CAD incorporation → "As-Built" stamped final issue.

### Cited Findings
- EXPRO: when a hard copy is revised, the previous version is removed from the filing library and retained per the records-retention procedure "to minimize the risk of unintended use of obsolete documents"; printed copies are uncontrolled (footer on every page) — [EXPRO Document Management Procedure](https://expro.gov.sa/api/uploads/Project%20Document%20Management%20Procedure.pdf)
- EXPRO: every document carries a Record Retention Code and Handover Index ID; "Issued for Handover" is a reason for issue; separate Records Retention and Turnover Procedure EPM-KRR-PR-000001 — EXPRO sources above
- Red-line: drawing annotated in red recording deviations, an intermediate record; as-built = clean drawing incorporating all red-lines into CAD/3D, delivered in final handover package — [Projectmaterials](https://blog.projectmaterials.com/quick-answers/epc/what-is-red-line-markup/)
- Agency as-built standards: red markups (Seattle), three base colours and full issue block (Alaska Railroad), final drawings marked "As-Built" for all systems (Brown University) — [Seattle SPU](https://seattle.gov/documents/Departments/SPU/Engineering/AsBuiltDrawingRequirements.pdf), [ARRC](https://AlaskaRailroad.com/sites/default/files/procurement/ARRC_As-Built_Standard.pdf), [Brown 01 17 71](https://facilities.brown.edu/sites/default/files/standards/01_17_71.pdf); also [MDT As-Built Red Lines](https://www.mdt.mt.gov/other/webdata/External/ESDC/Library/AsBuiltRedLines.pdf), [FDOT redline chapter](https://www.fdot.gov/docs/default-source/Construction/manuals/cpam/NewHistory/Chapter5s12Redline.pdf)
- Saudi Aramco SAEP-122 Record Books with check-listed record types (third-party copy) — [Scribd SAEP-122](https://www.scribd.com/document/424286351/SAEP-122-Project-Records-pdf)

### Inferences
- Platform needs: controlled-copy register for site (who holds which revision), automatic "superseded" watermark and recall on new revision, red-line markup linked to the base revision with "as-built required" flag on IFC drawings, and a handover index tree to which every register row is mapped (completeness % per system/area).

### Gaps
- No public DOE/final dossier index from Aramco/ADNOC/Shell retrieved; Hexagon completions white paper noted but not read — [Hexagon](https://bynder.hexagon.com/m/5633196ff464f614/original/Hexagon_PPM_Digitizing_EPC_Completions_White_Paper_US.pdf).
- Iranian EPC (MAPNA, OIEC, Petropars) practice and NIOC/IPS specs: not found in this pass.
