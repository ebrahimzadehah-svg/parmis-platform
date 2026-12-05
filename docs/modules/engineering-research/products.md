# Engineering document control / CDE products: capability benchmark (as of Dec 2026)

Research scope: Oracle Aconex, Bentley ProjectWise, Autodesk Docs/ACC (now marketed under Autodesk Forma), Procore, Asite, InEight Document, Thinkproject, Hexagon SDx/SDx2, AVEVA AIM, OpenText Extended ECM for Engineering, Dalux, Wrench SmartProject. About 20 searches and fetches. Primary vendor help pages were used where available. Coverage is uneven: Autodesk, Aconex, Procore and InEight help centres are public and detailed. Hexagon, AVEVA, OpenText, Thinkproject, Asite and Wrench publish mostly marketing material, so their mechanics are thinly sourced (see Gaps).

## Q1. Core objects, statuses and lifecycles per product

### Takeaway
Every leading product separates (a) a controlled document register with revisions, (b) a configurable review/approval workflow whose outcome is a project-defined review code that maps onto the document's status, and (c) a transmittal (formal, logged issue of a frozen package to named recipients, with receipt tracking). Vendor documents are handled either as a separate module (Aconex Supplier Documents, InEight Vendor Data) or as submittals (Procore, Autodesk Build, Dalux). Review-status vocabularies are **configured per project**, not fixed.

### Cited Findings

**Oracle Aconex**
- Review status labels are configured per project in "Review Sets"; a default set exists; once a workflow status set is saved it cannot be amended or deleted (a new set must be created instead) — [Aconex help: Configure review labels](https://help.aconex.com/project-admins/creating-review-status-labels-for-your-project/)
- Admins can map review statuses to a document status on entry to and completion of the workflow — [Aconex help: Configure review labels](https://help.aconex.com/project-admins/using-workflows-or-supplier-documents-with-your-projects)
- Supplier Documents: typical reviewer outcomes are Approved (no further action), Rejected (supplier must resubmit), Not reviewed (deferred) — [Aconex help: Review documents received from supplier](https://help.aconex.com/supplier-documents/review-documents-youve-received-from-your-supplier/)
- Supplier Documents are "packages" (shop drawings, product data, samples) submitted on an agreed schedule; reviews run through Aconex Workflows; package % completion can be shown only when package details are known in advance; Workflows and Supplier Documents require all participants to be Aconex users, whereas transmittals (Aconex Mail) let non-users take part; registered documents allow wet signatures — [Aconex implementation: Supplier (or Vendor) Documents](https://help.aconex.com/implementation/supplier-or-vendor-documents/)
- A Supplier Documents API exists — [Aconex Supplier Documents API guide](https://help.aconex.com/apis/supplier-documents-api-developer-guide/)
- Oracle Construction Intelligence exposes an "Aconex – Documents" subject area including a Review Status field — [Oracle docs: Aconex – Documents subject area](https://docs.oracle.com/en/industries/construction-engineering/intelligence/subject-area-reference-guide/aconex---documents.html)

**Autodesk Docs / ACC**
- Approval workflow templates: from 1-step up to 6-step (review steps followed by a final approval step); group templates (2–4 steps) contain a multi-reviewer group step; steps advance sequentially; each step has name, reviewer type and time allowed (calendar or working days) — [Autodesk help: Create and Edit Approval Workflows](https://help.autodesk.com/cloudhelp/ENU/Docs-Reviews/files/getting-started-reviews/Reviews_Create_Edit.html)
- Participants can be individuals, all members of a role, or all members of a company; max 30 reviewers; group steps have *key* and *optional* reviewers; by default all key reviewers must act, or a minimum number can be required; optional reviewers cannot advance the step — same source
- "Send back" to initiator allowed per configuration; finalised workflows cannot be deleted, only deactivated; edits apply only to reviews created afterwards — same source
- Review statuses: "Approved" and "Rejected" are built-in (relabelable), "Approved w/ comments" suggested; custom statuses each map to an underlying Approved or Rejected value; the file's review status updates automatically on completion — same source
- On completion, approved files can be copied to a target folder (on any file approved or all approved); if the target folder enforces a naming standard, Status and Revision attributes are added; published markups can be carried over; attributes can be auto-incremented (e.g. revision) and marked "required by approver" — same source
- Jan 2026 release: Transmittal public API GA; review auto-trigger conditions based on review status, file type and is/is-not-empty logic — [Autodesk blog: January 2026 ACC releases](https://www.autodesk.com/blogs/construction/?p=20962); Reviews write API — [APS blog, Sep 2025](https://aps.autodesk.com/blog/autodesk-construction-cloud-reviews-write-api-and-updates)
- Transmittal object: sender, company, timestamp, message, files with snapshot attributes (name, description, path, version, review status, last updated); statuses OPEN / TRANSMITTAL SENT / VOID; recipients can be members or non-members (non-members verify by email code); per-recipient Viewed and Downloaded tracking filtered by none/some/all companies/all recipients; XLSX export with cover page and recipient action statuses; ZIP limits 30 GB / 4,000 files — [Autodesk help: View Transmittals](https://help.autodesk.com/cloudhelp/ENG/Docs-Transmittals/files/View_Transmittal.html)
- Naming standards: built from an ISO 19650 template (Project, Originator, Volume/System, Level/Location, Type, Role, …) with configurable delimiter; enforced per folder; Desktop Connector validator shows conformance — [Autodesk help: Create Naming Standards](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/files-naming-standard/Set_Up_Naming_Standard.html); [ISO 19650 template](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/files-naming-standard/ns-set-up/ns-import/Naming_Standard_Template.html); [Status codes](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/files-naming-standard/Status_Codes.html)

**Procore**
- Submittals: workflow groups; first group gets Ball-in-Court (BIC) when sent for approval; BIC advances only when all required users in a step respond; with "Dynamic Approver Due Dates", a Reject/Revise-and-Resubmit returns BIC to the Submittal Manager; BIC returns to the Submittal Manager when the workflow ends; BIC can be changed only in Draft/Open — [Procore: Change the ball in court](https://support.procore.com/products/online/user-guide/project-level/submittals/tutorials/change-the-ball-in-court-on-a-submittal); [Best practices: workflow management](https://support.procore.com/products/online/user-guide/project-level/submittals/best-practices-submittals/best-practices-submittal-workflow-management)
- Procore recommends closing and creating a new submittal *revision* rather than moving BIC backwards, because reporting shows only current data and moving back hides true BIC durations — same best-practice source
- Drawings: OCR auto-names/numbers sheets and records discipline; detail callouts auto-hyperlinked; current set viewable/editable offline on mobile — [Procore Drawings product page](https://procore.com/project-management/drawings)
- Compare revisions: requires >1 revision; set comparison emails a PDF of each drawing vs. its previous revision; PDF-only; iOS compare in open beta — [Procore: Compare Drawing Revisions](https://support.procore.com/products/online/user-guide/project-level/drawings/tutorials/compare-drawing-revisions)

**Bentley ProjectWise Deliverables Management**
- Uses *transmittals* and *submittals* to exchange packages between organisations for review and approval — [Bentley readme: Transmittal/Submittal Design Review Workflow](https://DOCS.BENTLEY.COM/LiveContent/web/ProjectWise%20Deliverables%20Management%20Readme-v8/en/GUID-AF7748C5-037A-4D87-8A85-F2C3BFF1B02C.html)
- CONNECT Update 6 added a PDF review workflow integrated with the PDF Markup Service; Update 7 added Issue Resolution Service enhancements and download of marked-up PDFs in incoming submittals — [Bentley: New in Update 6](https://docs.bentley.com/LiveContent/web/ProjectWise%20Deliverables%20Management%20Readme-v9/en/GUID-5ADD8053-2E7E-46BA-BC22-4D8034B393E2.html); [Update 7](https://DOCS.BENTLEY.COM/LiveContent/web/ProjectWise%20Deliverables%20Management%20Readme-v9/en/GUID-7E78817D-4687-4C3D-863F-1152CB294EE5.html)
- Markups become *issues* tracked in an Issue Resolution Service portal listing all submittal issues for the project; the reviewer acknowledges the new submittal version and verifies issues fixed on the new PDF version (closed-loop comment resolution) — [Bentley: Verify Issues Have Been Fixed](https://docs.bentley.com/LiveContent/web/ProjectWise%20Deliverables%20Management%20connector%20for%20ProjectWise-v9/en/GUID-69281ED3-063C-4F7C-9BFC-F1755335CCD7.html); [View response for closed issue](https://DOCS.BENTLEY.COM/LiveContent/web/ProjectWise%20Deliverables%20Management%20Portal%20Help-v8/en/GUID-5EA8AF8A-6C25-49E0-8D66-CDF8A1DA4A6A.html)

**InEight Document (Vendor Data)**
- Hierarchy: contract → items purchased → deliverable line items → documents; the Vendor Data Requirement list can be defined at any of these levels early in the project — [InEight: Vendor Data in InEight Document](https://learn.ineight.com/Document_Enhanced/Content/Vendor_Data/Vendor_Data_in_InEight_Document.htm); [Vendor Data user guide PDF, release 25.9](https://learn.ineight.com/Document_Enhanced/Content/Resources/PDFUserGuides/Vendor_Data.pdf)
- Vendor uploads land in a *holding area* for QC before entering the main register; holding area has audit history — [InEight: Processing Vendor Documents](https://learn.ineight.com/Document_Enhanced/Content/Vendor_Data/Processing_Vendor_Documents.htm)
- Return transmittal to vendor carries Review status and Resubmittal Due Date; on resubmission status becomes "Vendor Submitted" and revision advances; a liquidated-damages process can track late submissions; received date editable; expediting supported — [InEight: Returning Vendor Documents](https://learn.ineight.com/Document/Content/Vendordata/Returning_Vendor_Documents.htm); [Vendor Data Register](https://learn.ineight.com/Document/Content/Vendordata/Using_the_Vendor_Data_Register.htm)

**Dalux (Box)**
- Uploading a file under the same name creates a new version automatically; full version history — [Dalux: Update drawing and document versions](https://support.dalux.com/hc/en-us/articles/360018758033-Update-drawing-and-document-versions)
- Separate "Files" (work in progress) and "Published files" (authorised for construction); a designated role authorises publication — [Dalux: File areas and publishing for construction](https://support.dalux.com/hc/en-us/articles/27068797682204-Step-3-File-areas-and-publishing-files-for-construction)
- On publishing, a stamp (authoriser, date, status) and a QR code are applied to drawings; the QR code shows whether the sheet is the latest version — same source / [Dalux: Publish designs for construction](https://support.dalux.com/hc/articles/27069013804060)
- Dedicated design-submittals workflow — [Dalux: Design submittals](https://support.dalux.com/hc/en-us/articles/13569749926428-Design-submittals); markups on drawings between scheduled revisions — [Dalux help](https://support.dalux.com/hc/en-us/articles/29371419260828-Drawing-markups-between-scheduled-revisions)

**Wrench SmartProject**
- Vendor marketing: generates and manages a Comment Resolution Sheet (CRS), captures client comments and approval status, vendor document submission/review/comment resolution, automated transmittals with coversheets generated from project templates; coversheet can be signed/stamped in-system — [Wrench feature list](https://www.wrenchsp.com/?p=21977); [Wrench EDMS page](https://www.wrenchsp.com/?p=18958)
- G2 reviewers mention revision/transmittal/approval tracking and "revisions and versions under the same document"; overall G2 rating seen at ~3.1/5 — [G2: Wrench SmartProject reviews](https://g2.com/products/wrench-smartproject/reviews)

**Hexagon HxGN SDx / SDx2**
- SDx positioned for document management & control plus engineering data management for owner-operators and EPCs; transmittals, technical query (TQ) management, management of change and non-conformity listed as work processes to adopt after basic information access — [Hexagon SDx Projects brochure (2018)](https://bynder.hexagon.com/m/6ed5eaa4cdfdd76a/original/Hexagon_PPM_HxGN_SDx_Projects_Brochure_US_2018.pdf); [Hexagon SDx Operations brochure](https://bynder.hexagon.com/m/22dd9806f5d6962b/original/Hexagon_PPM_HxGN_SDx_Operations_US_2018.pdf)
- Vendor and design documents complete tag information (tag-centric model) — [Hexagon: SDx Connector for PM white paper](https://bynder.hexagon.com/m/175ccc668cc88651/original/Hexagon_PPM_Bust_through_Barriers_with_SDx_Connector_for_PM_White_Paper_US.pdf)
- SDx2 (cloud) blog posts cover design review and issue management — [Hexagon: Modernizing design review & issue management with SDx2](https://aliresources.hexagon.com/smart-digital-reality/modernizing-design-review-issue-management-with-hxgn-sdx2); [What's new SDx2](https://aliresources.hexagon.com/cloud/whats-new-hxgn-sdx2-is-here)

**OpenText Extended ECM for Engineering**
- Capabilities listed: revision control, review and approval, transmittal management, contractual deliverables management (with Core Collaboration for Engineering), project-to-operations handover, SAP PM integration via Extended ECM for SAP — [OpenText product overview PDF](https://www.opentext.com:443/assets/documents/en-US/pdf/opentext-pp-extended-ecm-for-engineering-en.pdf); [OpenText: Management of capital projects and transmittals](https://www.opentext.com/solutions/management-of-capital-projects-and-transmittals)

**Thinkproject, Asite**
- Thinkproject describes its CDE (NextGen) as governed review/approval workflows, metadata management, version control, audit traceability (ISO 19650 framing) — [Thinkproject blog: ISO 19650](https://www.thinkproject.com/insights/blog/iso-19650-bim/)
- Asite: status codes/"Purpose of Issue" assigned to a document trigger a workflow to the relevant stage; Asite holds BSI Kitemark for ISO 19650 (renewed 2026) — [Asite blog: 4 steps to ISO 19650](https://asite.com/blogs/4-steps-to-becoming-iso-19650-compliant); [Asite news 2026](https://www.asite.com/news/asite-renews-bsi-kitemark-iso-19650-2026)

### Inferences
- Common core data model across products: Document (stable number + metadata) → Revision (contractual, e.g. P01/C01 or A/B/0) → Version/file (technical upload); Review (instance of a workflow template) with per-step participants and due dates; Review outcome code mapped to document status; Transmittal (immutable snapshot of revisions + attributes + recipients + per-recipient receipt state); Issue/markup linked to a page location and to a revision.
- Autodesk's "custom status mapped to Approved/Rejected" and Aconex's "review status → document status mapping" are the same pattern: free project labels over a fixed small semantic enum. PAX should copy the pattern (not the labels).
- Aconex's "saved status sets are immutable" and Autodesk's "finalised workflows only deactivate; edits apply to new reviews only" show a shared principle: workflow definitions are versioned and running instances keep their definition.

### Gaps
- No public detail found on Aconex's Document Register numbering rules, Aconex Mail transmittal acknowledgement, or Aconex "Document Processes" beyond the index page ([Aconex Document Processes](https://help.aconex.com/document-processes-release/)).
- ProjectWise "Project Delivery"/Design Integration document lifecycle (states, numbering via "Document Code") not confirmed in this pass.
- AVEVA Asset Information Management: no source retrieved — mechanics unknown from this research.
- Thinkproject, Asite and Wrench: no public help-level documentation found for statuses, review codes or MDR mechanics.

## Q2. How specific mechanisms are modelled (numbering, revision/version, sets, distribution, transmittals, review, markup, CRS, KPIs, MDR, VDRL, RFI/TQ, handover, QR, compare)

### Takeaway
Numbering validation against ISO 19650 fields, configurable multi-step review with due dates, transmittals with receipt tracking, in-browser PDF markup, revision compare and offline mobile current sets are documented in the major cloud products. MDR planned-vs-actual / earned value and formal CRS are the strongest in EPC-oriented tools (InEight, Wrench, Aconex supplier docs) and weakly documented in construction-oriented tools (Procore, Dalux).

### Cited Findings
- **Numbering/metadata**: Autodesk enforces naming standards per folder with ISO 19650 template fields and delimiter choice — [Autodesk Naming Standards](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/files-naming-standard/Set_Up_Naming_Standard.html). ISO 19650 sets requirements; National Annexes (e.g. UK) define the actual codes — [Autodesk blog, ISO 19650 workflows](https://www.autodesk.com/blogs/construction/autodesk-workflows-iso-19650/)
- **Status/suitability codes**: Autodesk lists S-codes (shared) and A-codes (published, contractual) — [Autodesk help: Status Codes](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/files-naming-standard/Status_Codes.html); a Designing Buildings guide describes A1 differently (conflicting) — [Designing Buildings](https://www.designingbuildings.co.uk/wiki/Guide_to_ISO_19650_for_Architecture_Firms_(2026)); the UK code set has changed (D-codes removed, S5 introduced) and is widely criticised as complex — [BIMplus: Status codes – why the complexity](https://bimplus.co.uk/status-codes-why-complexity)
- **Revision vs version**: Dalux auto-versions on same-name upload — [Dalux](https://support.dalux.com/hc/en-us/articles/360018758033-Update-drawing-and-document-versions); Autodesk auto-increments revision attribute on approval and adds Status+Revision when copying to a naming-enforced folder — [Autodesk workflows](https://help.autodesk.com/cloudhelp/ENU/Docs-Reviews/files/getting-started-reviews/Reviews_Create_Edit.html); Wrench reviewers cite revisions and versions under one document — [G2 Wrench](https://g2.com/products/wrench-smartproject/reviews)
- **Current/IFC set**: Dalux WIP vs Published (for construction) area with authoriser — [Dalux](https://support.dalux.com/hc/en-us/articles/27068797682204-Step-3-File-areas-and-publishing-files-for-construction); Procore current drawing set offline on mobile — [Procore Drawings](https://procore.com/project-management/drawings); Autodesk "copy approved files to folder" acts as promotion to a published container — [Autodesk workflows](https://help.autodesk.com/cloudhelp/ENU/Docs-Reviews/files/getting-started-reviews/Reviews_Create_Edit.html)
- **Transmittal content/receipt**: Autodesk snapshot attributes + per-recipient viewed/downloaded + XLSX cover sheet — [Autodesk transmittals](https://help.autodesk.com/cloudhelp/ENG/Docs-Transmittals/files/View_Transmittal.html); InEight return transmittal includes review status and resubmittal due date — [InEight](https://learn.ineight.com/Document/Content/Vendordata/Returning_Vendor_Documents.htm); Wrench template-generated coversheets, signed in-system — [Wrench](https://www.wrenchsp.com/?p=21977)
- **Review mechanics**: serial steps, group steps with key/optional reviewers and minimum quorum, calendar/working-day durations, send-back — [Autodesk](https://help.autodesk.com/cloudhelp/ENU/Docs-Reviews/files/getting-started-reviews/Reviews_Create_Edit.html); BIC and all-required-respond rule — [Procore](https://support.procore.com/products/online/user-guide/project-level/submittals/best-practices-submittals/best-practices-submittal-workflow-management); Reviews list filterable by Next action by / Next action due — [Autodesk Review and Approve](https://help.autodesk.com/cloudhelp/ENU/Docs-Reviews/files/Reviews_Review_and_Approve.html)
- **Markup → issue → verify loop (CRS-like)**: Bentley PDF Markup + Issue Resolution Service — [Bentley](https://docs.bentley.com/LiveContent/web/ProjectWise%20Deliverables%20Management%20connector%20for%20ProjectWise-v9/en/GUID-69281ED3-063C-4F7C-9BFC-F1755335CCD7.html); Wrench CRS generation — [Wrench](https://www.wrenchsp.com/?p=18958)
- **Turnaround KPIs**: Procore warns that moving BIC backwards corrupts duration reporting — [Procore](https://support.procore.com/products/online/user-guide/project-level/submittals/best-practices-submittals/best-practices-submittal-workflow-management); InEight tracks late vendor submissions for liquidated damages — [InEight Vendor Data guide](https://learn.ineight.com/Document_Enhanced/Content/Resources/PDFUserGuides/Vendor_Data.pdf); Aconex package % completion — [Aconex](https://help.aconex.com/implementation/supplier-or-vendor-documents/)
- **VDRL / supplier portal**: InEight hierarchy contract→PO item→deliverable line, holding area QC — [InEight](https://learn.ineight.com/Document_Enhanced/Content/Vendor_Data/Vendor_Data_in_InEight_Document.htm); Aconex supplier packages — [Aconex](https://help.aconex.com/implementation/supplier-or-vendor-documents/)
- **TQ / RFI**: Hexagon SDx lists technical query management as a work process — [Hexagon brochure](https://bynder.hexagon.com/m/6ed5eaa4cdfdd76a/original/Hexagon_PPM_HxGN_SDx_Projects_Brochure_US_2018.pdf)
- **QR on sheets**: Dalux QR code indicates whether the drawing is latest — [Dalux](https://support.dalux.com/hc/articles/27069013804060)
- **Compare revisions**: Procore overlay compare, set compare emailed as PDF — [Procore](https://support.procore.com/products/online/user-guide/project-level/drawings/tutorials/compare-drawing-revisions)
- **Handover**: OpenText positions handover to operations and SAP PM integration — [OpenText](https://www.opentext.com:443/assets/documents/en-US/pdf/opentext-pp-extended-ecm-for-engineering-en.pdf); Hexagon: vendor documents complete tag information — [Hexagon white paper](https://bynder.hexagon.com/m/175ccc668cc88651/original/Hexagon_PPM_Bust_through_Barriers_with_SDx_Connector_for_PM_White_Paper_US.pdf)
- **Audit trail / records**: Aconex Mail items cannot be erased (reviewer comment) — [G2 Aconex reviews](https://g2.com/products/oracle-aconex/reviews)

### Inferences
- For an EPC benchmark, the differentiating mechanics are: (1) VDRL tied to purchase order line items with expected dates and LD tracking (InEight), (2) a QC holding area before vendor documents enter the register (InEight), (3) issue-level comment tracking with verification on the next revision (Bentley), and (4) promotion of approved revisions into an issued/published container with a stamp and QR (Dalux, Autodesk).
- Procore's warning implies KPIs should be computed from an immutable event log of BIC transitions, not from current state.

### Gaps
- No sourced detail on distribution matrices / auto-distribution rules for any product (Aconex, Wrench and Asite are commonly said to support them, but not confirmed here).
- MDR with planned vs actual dates and progress / earned-value weighting: not confirmed from a primary source for any product in this pass.
- Offline field access confirmed only for Procore; others not checked.
- Model-based review (3D) and DWG in-browser markup not researched in depth.

## Q3. Table stakes vs differentiators (2025-2026), incl. AI

### Takeaway
Table stakes: cloud register with revision history, naming validation, configurable review workflows with due dates, transmittals with receipt tracking, PDF markup, revision compare, mobile/offline current set, APIs, audit trail. AI differentiators currently shipping are mainly OCR/AI title-block extraction and sheet auto-naming; AI review assistants are emerging but poorly documented.

### Cited Findings
- Autodesk Automated Drawing Extraction uses OCR on title blocks of single- and multi-page PDFs, with admin-defined title-block templates (capture areas), and publishes to folders or Sheets — [Autodesk help](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/Automated_Drawing_Extraction.html)
- Procore uses OCR to auto-name/number sheets, record discipline and hyperlink callouts — [Procore Drawings](https://procore.com/project-management/drawings)
- Apryse (SDK vendor) announced AI CAD title-block extraction in Oct 2025, i.e. the capability is becoming commoditised as a component — [Apryse blog](https://apryse.com/blog/automate-cad-title-block-extraction)
- Bluebeam offers AI title-block recognition — [IMAGINiT on Bluebeam AI](https://resources.imaginit.com/construction/embracing-ai-bluebeam-s-innovative-solutions-for-the-aeco-industry) (secondary source)
- Research notes title-block extraction is harder on legacy drawings that do not follow standards — [arXiv 2504.08645](https://arxiv.org/abs/2504.08645v1)
- Autodesk Jan 2026: review auto-trigger rules and public Transmittal API — [Autodesk blog](https://www.autodesk.com/blogs/construction/?p=20962)
- Autodesk markets "Forma for Construction AI" — [Autodesk](https://www.autodesk.com/solutions/aec/construction-ai-software)

### Inferences
- Rule-based auto-start of reviews and public APIs for transmittals/reviews are becoming expected in 2026.
- A new product can differentiate by: AI metadata extraction + validation against the project numbering scheme at upload; automatic CRS consolidation; predictive overdue alerts; and linking documents to tags, POs, WBS and progress (where construction-oriented tools are weak).

### Gaps
- Aconex, ProjectWise, Hexagon and AVEVA AI features in document control not confirmed in this pass. A claim that "Procore Helix" launched Jan 2026 appeared only in a secondary search summary and was not verified.

## Q4. Common user complaints

### Takeaway
Reviews repeatedly cite slowness, dated/clunky UI, unreliable search, high cost, limited customisation and weak support (Aconex), and a generally mediocre score for niche EPC tools (Wrench ~3.1 on G2). The Procore help itself documents a reporting weakness (current-state-only BIC data).

### Cited Findings
- Aconex: slow performance, especially bulk upload; dated UI; search requiring exact document names and sometimes returning nothing; search/reporting less accurate than a manually kept register; cost; limited customisation; internet-only — [Capterra Aconex reviews](https://www.capterra.com/p/220249/Oracle-Aconex/reviews/); [G2 Aconex reviews](https://g2.com/products/oracle-aconex/reviews)
- Aconex Mail: users want items to open on the same page as the inbox, and a right-click "open in new tab" — [G2 Aconex reviews](https://g2.com/products/oracle-aconex/reviews)
- Wrench: mixed G2 reviews; overall ~3.1/5 at time of capture; one reviewer says the system "creates issues" — [G2 Wrench reviews](https://g2.com/products/wrench-smartproject/reviews)
- Procore: reporting shows only most current data, so moving BIC backwards hides true durations — [Procore best practices](https://support.procore.com/products/online/user-guide/project-level/submittals/best-practices-submittal-workflow-management)
- Autodesk: user idea request for multi-step reviewer approval indicates earlier limits of Docs reviews — [Autodesk forum idea](https://forums.autodesk.com/t5/acc-ideas/docs-reviews-multi-step-reviewer-approval/idi-p/12541180)
- UK status-code complexity criticised — [BIMplus](https://bimplus.co.uk/status-codes-why-complexity)

### Inferences
- Avoidable weaknesses for PAX: fast full-text and fuzzy search over number/title/metadata; bulk upload that validates names before upload; history-preserving KPI computation; simple status vocabulary with mapping to ISO codes; usable offline/mobile; no per-module "all participants must be licensed users" barrier for vendors.

### Gaps
- No G2/Capterra review digest gathered for ProjectWise, ACC, Procore, Asite, InEight, Thinkproject, Dalux, Hexagon, AVEVA or OpenText in this pass.
