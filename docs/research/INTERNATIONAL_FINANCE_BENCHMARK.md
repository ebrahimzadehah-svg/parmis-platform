# International finance benchmark — the floor of PAX finance (research, 1405/09/15)

- **Why:** the owner (1405/09/15): "the floor of our finance is what leading ERPs do in the world today, and there is no ceiling: we must be creative". This is the international and French half; the Iranian floor (Sepidar) is in `SEPIDAR_PARITY_MATRIX.md`.
- **Method:** public product documentation and official French sources, read 2026-12-05. Capabilities are described in our own words; no vendor text, screen or code is copied. **[R]** = page read directly; **[S]** = from a search summary only (sap.com, oracle.com, netsuite.com and sage.com product pages refused automated reading); [S] items must be confirmed before they become acceptance criteria.
- **Status:** research, not a design. Dispositions per capability go into the parity matrix and FINANCE_DESIGN.

## 1. Capability floor

| Area | What the leading products do | Seen in |
|---|---|---|
| One journal | one line-item journal for financial and management accounting, no reconciliation between them; source documents kept beside it | SAP Universal Journal [S] |
| Dimensions | free dimensions on every line (project, site, cost centre…), account-and-dimension combinations, rule-based allocations, settlement | D365 GL [R], Sage Intacct [S] |
| Parallel books | local GAAP and IFRS side by side | SAP, ByDesign, Oracle multi-GAAP [S] |
| Year end | closing and opening entries (à-nouveaux); irreversible fiscal closing of periods and years, separate from ordinary locks | D365 [R], BC France [R] |
| Group | consolidation with eliminations, intercompany, currency translation, minority interests | D365 [R], Sage Intacct, CMiC [S], Cegid XRP Flex [R] |
| Currencies | transaction / accounting / reporting currency, periodic revaluation of open items and balances | D365 [R] |
| Payables | 2- and 3-way matching; invoice capture by OCR and agents from a mailbox; proposed accounts for unmatched lines | Odoo, BC Payables Agent, Oracle, Sage Intacct [S], Vista [R] |
| E-invoice inbound | Factur-X / UBL parsed to purchase lines, vendor found by SIREN/VAT/name | BC France [R] |
| Payment fraud | vendor master changes near a payment, IBAN mismatch, first payment to a new supplier, beneficiary check | NetSuite [S], Pennylane [R] |
| Bank | feeds and statement import; rule-based matching 1:1, 1:n, n:m; fees, underpayment; AI match suggestions with a stated reason, human decision, log and undo | D365 [S], Odoo [S], NetSuite 2026.1–2 [S], BC Copilot [S] |
| Cash forecast | from orders, AR/AP, budgets, project forecasts, expected VAT payments, per-party payment delays; all companies in group currency | D365 [R]; SAP cash agent [S] |
| Payments | payment classes, statuses, slips (bordereaux), SEPA export, archive | BC France [R] |
| Assets and leases | accelerated fiscal depreciation (France); IFRS 16 right-of-use asset and liability, remeasurement, short/low-value exemptions | BC France [R], D365 leasing, Oracle [S] |
| Budget | budget models feeding the cash forecast; commitments flow into the forecast when committed | D365 [R], CMiC [S], Procore [R] |
| Projects and revenue | fixed price by completed contract or percentage of completion; estimate to complete; per contract line; WIP and over/under billing | D365 Project Operations, BC WIP, CMiC [S] |
| Construction | schedule-of-values progress billing (AIA-style), retention per line with release, subcontractor compliance (insurance, lien waivers), change events and orders, job cost drill-down | Procore [R/S], Sage Intacct, Spectrum, CMiC, Vista [R/S] |
| Close | central close task list with exceptions, AI flags for missing or abnormal entries, bottleneck analytics | NetSuite 2026.1, Sage Intacct 2026 R1 [S] |
| Controls | gapless numbering; hash-chained validated entries with an integrity report; log of who or what made every match or AI action; role-restricted cross-company views | NetSuite [S], Odoo France [R], D365 [R] |
| Tax | tax codes and methods, fiscal positions remapping taxes and accounts, reverse charge, DEB/DES | D365, Odoo FR, BC FR [R] |
| AI | explainable match suggestions, anomaly detection (unusual amounts, dimension mismatches), invoice agents, cash agents | NetSuite, Sage, Oracle, SAP [S] |

## 2. French obligations

### 2.1 FEC
- Basis: LPF art. A.47 A-1; doctrine BOI-CF-IOR-60-40-20 [R].
- **Content:** every entry of the year, line by line, including opening (à-nouveaux) and inventory entries. Centralisation entries are excluded.
- **Numbering and amounts:** chronological numbering without gaps (may be per journal). Debit and credit are numeric, with 0 rather than blank.
- **Format:** flat file with a header line, or XML against the published XSD, together with a description file.
- **Fields:** JournalCode, JournalLib, EcritureNum, EcritureDate, CompteNum, CompteLib, CompteAuxNum, CompteAuxLib, PieceRef, PieceDate, EcritureLib, Debit, Credit, EcritureLet, DateLet, ValidDate, Montantdevise, Idevise.
- **ValidDate** is the date a draft becomes final.
- **File name:** SIREN + "FEC" + closing date.
- **Accounts and language:** accounts follow the PCG; entries must be in French for years closed from 2015.

### 2.2 VAT returns
- **Normal real regime:** CA3, monthly or quarterly.
- **Simplified regime:** annual CA12 (3517) with two instalments, 55% in July and 40% in December [S].

### 2.3 Liasse fiscale
Usually through partner tools (Teledec for Odoo; Pennylane pre-fills IS, CVAE and DAS2) [R/S].

### 2.4 E-invoicing reform
Sources: impots.gouv.fr, service-public F39785, A18953, A18802 [R].
- **1 September 2026:** every company must be able to receive e-invoices; large companies and ETI must issue and e-report.
- **1 September 2027:** SMEs and micro-enterprises must issue and e-report.
- **Approved platforms (PA)** are the only recognised intermediaries. A "compatible solution" (an ERP) cannot transmit to the administration itself.
- **Directory (annuaire):** lists each company's PA and billing addresses.
- **Scope:** domestic B2B goes through e-invoicing; B2C, international and payment data go through e-reporting.
- **E-reporting rhythm:** every ten days (transactions) and monthly (payments) under the normal regime; monthly under the simplified regime; every two months under the franchise.
- **Formats:** UBL, CII and Factur-X; spreadsheets are not accepted.
- **New mentions:** buyer's SIREN, delivery address, goods/services/both, and the option to pay VAT on debits.
- **Penalties:**

| Breach | Penalty | Annual cap |
|---|---|---|
| Invoice not issued electronically | €50 per invoice | €15,000 |
| Missing e-reporting transmission | €500 per transmission | €15,000 |
| No PA to receive invoices | formal notice, then €500, then €1,000 every 3 months | — |

- **PA status of the products:** Odoo, Pennylane, Cegid and Sage 100 are approved platforms; D365 and Business Central connect through one.
- **PAX:** must connect to a PA (an owner decision, a paid service) and must not present itself as one.

### 2.5 Reverse charge in construction subcontracting
- Basis: CGI 283-2 nonies [R].
- **Subcontractor:** invoices without VAT, with the mention "autoliquidation".
- **Main contractor:** self-assesses the VAT and deducts it. If it forgets, the penalty is 5% of the VAT.
- **Exception:** does not apply when the subcontractor is under the "franchise en base" regime.
- **PAX:** a flag on each subcontract drives the invoice mention, the VAT codes, the CA3 lines and the e-invoice category.

### 2.6 Retention (retenue de garantie)
Law 71-584 of 16 July 1971, private works [S]:
- at most 5%;
- deposited with a third party (consignation), or replaced by a bank or insurer guarantee;
- released one year after acceptance unless the owner objects by registered letter.

Public contracts follow the public procurement code and the CCAP (not verified).

### 2.7 Accounting software (not NF525, which is for tills)
- **Irreversibility:** an entry cannot be changed or deleted once validated [S BOI-BIC-DECLA-30-10-20-40].
- **Period closing procedure** (PCG).
- **Audit trail** from document to entry and back (PCG 911-3).
- **Gapless chronological numbering.**
- **The FEC itself.**
- **Hash chain (Odoo):** goes beyond the legal minimum.

## 3. Strengths, and where PAX goes beyond

**Strongest at:**

| Product | Strongest at |
|---|---|
| SAP | one journal and group |
| Oracle | multi-GAAP, leases and ledger agents |
| NetSuite | AI close and explainable bank matching |
| D365 | cash forecasting, IFRS 16, percentage-of-completion revenue, French e-reporting documentation |
| Odoo | the French package in one place: PA, hash chain, FEC, liasse |
| Pennylane / Cegid / Sage 100 | French-native |
| Procore / Vista / Spectrum / CMiC | field-to-finance, retention and subcontract lifecycle (US-centric) |

**Gaps none of them fills, which become innovation targets for PAX:**
1. **One ledger for France and Iran:** both country packs, dual fiscal calendars, EUR/IRR with several official rate types.
2. **France-native construction billing:**
   - monthly progress statements (situations de travaux) that become Factur-X e-invoices;
   - automatic reverse charge for subcontracts;
   - 5% retention with deposit or guarantee and its release date;
   - direct payment of subcontractors by the owner (loi 1975), the final account (DGD) and revision indices.
   
   These last terms are domain knowledge, to be confirmed.
3. **One event chain from the site to the statutory books:** progress and changes drive revenue (percentage of completion), WIP, the cash forecast and the e-invoice.
4. **Explainable AI with an evidence pack** (reason, human decision, undo), written into the tamper-evident trail.
5. **Continuous reconciliation of e-reporting** (what the PA received) against the ledger and the CA3, every ten days.
6. **A subcontractor risk score** that gates payment runs: compliance, reverse charge, IBAN change, first payment, retention exposure, payment history.
7. **Close management fed by the project portfolio:** cut-off, accruals, percentage-of-completion re-estimates, retention.
8. **Project-level cash forecasting** from billing schedules, retention release dates, guarantee expiries and the client's actual payment behaviour.

## 4. Main sources
- impots.gouv.fr (je-passe-la-facturation-electronique, partir-de-quand-suis-je-concerne)
- service-public F31808, F39785, A18953, A18802
- bofip BOI-CF-IOR-60-40-20
- justice.fr, autoliquidation in BTP
- Odoo 18 France localisation
- learn.microsoft.com: D365 GL, FEC, e-reporting, cash flow forecasting; Business Central France and its e-invoicing
- pennylane.com
- cegid.com XRP Flex
- procore.com
- trimble.com Vista
- Search-only sources (SAP, Oracle, NetSuite, Sage, CMiC, Spectrum) are listed in the research transcript and must be confirmed before use.
