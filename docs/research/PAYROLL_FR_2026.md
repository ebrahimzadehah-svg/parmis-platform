# French payroll rules 2026 — research for the payroll engine (1405/09/15)

- **Why:** the owner (1405/09/15) wants payroll from each employee's contract, legally exact in France and Iran, researched from official sources.
- **Scope:** construction (BTP) and engineering employers: CDI, CDD, apprentices; temporary agency work excluded.
- **Method:** official sources first: service-public, bofip, Journal officiel (décret 2026-509), net-entreprises, agirc-arrco. urssaf.fr, boss.gouv.fr, info.gouv.fr, economie.gouv.fr and some Légifrance pages refused automated reading, so a few figures come from professional tables (CAPEB, CIBTP, FNTP, legisocial, Tissot) and are marked M.
- **Confidence:** H = official source read; M = secondary or partly confirmed; L = uncertain.
- **Rules in the engine:** every rule goes in as a dated, versioned value with its source and confidence, and is checked by the company's expert-comptable before real use (see PAYROLL_DESIGN).

## Main findings
1. **The SMIC changed three times in 2026:**
   - 1 Jan: 12.02 €/h;
   - 1 Jun: 12.31 €/h (automatic, inflation above 2%);
   - 1 Dec: 12.51 €/h (décret 2026-1082).
   
   The SMIC is therefore stored with effective dates.
2. **RGDU replaces the old reductions from 2026:**
   - The reduced employer rates for sickness (7%) and family allowances (3.45%) are abolished; everyone pays 13% and 5.25%.
   - The only relief is the RGDU, on pay below 3 SMIC.
   - Décret 2026-509 freezes the SMIC used in the RGDU at its 1 January value for the whole of 2026.
3. **Some BTP minimum rates fall below the SMIC** (for example Île-de-France ouvriers, coefficients 150–185). The pay floor is max(grid amount, SMIC).
4. **The neutral withholding grid changed on 1 May 2026.**

## Rules

| # | Rule | Computation | 2026 value | Source | Conf. |
|---|---|---|---|---|---|
| 1a | SMIC | monthly = hourly × 151.67 | 12.02 €/h → 1,823.03 € (1 Jan); 12.31 → 1,867.02 € (1 Jun); 12.51 → 1,897.35 € (1 Dec) | service-public F2300, A18916 | H |
| 1b | BTP minimum rates | regional grids for ouvriers (IDCC 1596/1597) and ETAM (2609) by coefficient; national grid for cadres (2420); TP have their own; pay = max(grid, SMIC) | Île-de-France ouvriers >10 from 5 Feb 2026: coef 150 = 1,843; 170 = 1,855; 185 = 1,899; 210 = 2,038; 230 = 2,164; 250 = 2,292; 270 = 2,510 €. Other regions not read | juristique.org; Tissot; ffbatiment.fr | M |
| 1c | Finding the grid | key: employer IDCC + region + category + coefficient + effective date | each region changes on its own date: dated table per region | ffbatiment.fr | M |
| 2a | Working week and overtime | 35 h; +25% for hours 36–43, +50% from hour 44; an agreement may set a rate down to 10% | — | Code du travail L3121-27/33/36 | H |
| 2b | Overtime contingent and compulsory rest | 220 h/year if no agreement; beyond it, rest of 50% (≤20 employees) or 100% (>20) | BTP ouvriers under the 1998 agreements (Cass. 15 Jan 2025), contested | Tissot; FFB | M |
| 2c | Overtime: employee relief | overtime pay × pension rates, capped at 11.31% | 11.31% | CSS L241-17, D241-21 | M |
| 2d | Overtime: employer flat deduction | per hour | <20 employees: 1.50 €; ≥20: 0.50 € (LFSS 2026 extends it to 250+); monetised rest day 3.50 € | LFSS 2026 | M |
| 2e | Overtime: income tax | exempt up to 7,500 € net a year; CSG/CRDS still due | 7,500 € | CGI 81 quater | M |
| 2f | Night and Sunday work | night 21:00–06:00 unless an agreement says otherwise; premiums by agreement | BTP premiums not found | Code du travail | L–M |
| 2g | BTP short-distance travel | zones 1A–5 in 10 km rings; regional amounts | exemption limits: meal 10.40 / 21.40 / 7.50 €; transport 3.00 / 6.10 / 9.10 / 12.10 / 15.20 € by zone (+20% electric) | legisocial; Tissot | M |
| 2h | BTP long-distance travel | daily meal and lodging limits; −15% from month 4, −30% from month 25, at most 6 years | metropolitan 2026 amounts not found | Tissot | M/L |
| 2i | Bad-weather stoppage | 75% × hourly pay × (hours lost − 1 waiting hour); at most 9 h/day, 45 h/week, 55 days/year; reimbursed by the CIBTP | employer rate 1 Apr 2026–31 Mar 2027: gros œuvre/TP 0.68%, second œuvre 0.13%, above an allowance of 96,168 €/year | service-public F17047; fntp.fr | H |
| 2j | BTP leave fund (CIBTP) | the employer pays a contribution; the fund pays the leave and the 30% holiday bonus | IDF 20.20% from 1 Apr 2026 (other funds 20.35%, 20.70%); OPPBTP 0.11% | cibtp | M |
| 3a | Paid leave accrual | 2.5 days/month (max 30); during sickness 2 days/month (max 24); BTP reference year 1 Apr–31 Mar | — | service-public F2258 | H |
| 3b | Paid leave pay (outside BTP) | the better of 1/10 of the period's gross and maintien | — | L3141-24 | H |
| 3c | Daily sickness allowance (IJSS) | daily base = last 3 months' gross ÷ 91.25, capped at 1.4 SMIC; allowance 50%; 3 waiting days | max 43.67 €/day | service-public F3053 | H |
| 3d | Legal employer top-up | 1 year's seniority; 7 waiting days; 90% for 30 days then 66.66% for 30 days (+10 days each per 5 years) | — | L1226-1 | M |
| 3e | BTP ouvriers top-up | ordinary illness: day 4–48 100%, day 49–90 75%; work accident: no waiting period, up to 100% for 90 days; then PRO BTP | — | CCN 1597 | M |
| 3f | Public holidays | 11 days; 1 May off and paid (+100% if worked); others paid with ≥3 months' seniority | — | L3133 | M |
| 4a | Social security ceiling | — | PMSS 4,005 €, PASS 48,060 € | arrêté 22 Dec 2025 | H |
| 4b | Health insurance | employer 13% (the 7% reduced rate is abolished) | 13% | CAPEB | H |
| 4c | Basic pension | capped: employer 8.55% + employee 6.90%; uncapped: 2.11% + 0.40% | — | CAPEB | H |
| 4d | Family allowances | 5.25% (the 3.45% rate is abolished) | 5.25% | CAPEB | H |
| 4e | Work accident (AT/MP) | rate notified to each company each year | per company | CAPEB | H |
| 4f | CSG and CRDS | base 98.25% of gross up to 4 PMSS, plus employer health/prévoyance; deductible CSG 6.80%, non-deductible 2.40%, CRDS 0.50% | — | CAPEB | H |
| 4g | Unemployment, AGS, APEC | 4.00%; 0.25%; APEC 0.036/0.024% (cadres); up to 4 PMSS | — | CAPEB | H |
| 4h | AGIRC-ARRCO | T1 7.87% (4.72 / 3.15); T2 21.59% (12.95 / 8.64); BTP ETAM T1 4.47 / 3.40, T2 12.70 / 8.89; CEG T1 2.15%, T2 2.70%; CET 0.35% if pay > PMSS | T2 ceiling 32,040 €/month | agirc-arrco; CAPEB | H |
| 4i | FNAL, CSA, social dialogue | FNAL 0.10% (<50) or 0.50% (≥50); CSA 0.30%; 0.016% (+0.15% BTP ≤10) | — | CAPEB | H |
| 4j | Transport levy | ≥11 employees; rate set for each commune | look-up | Urssaf (not reachable) | M |
| 4k | Training and apprenticeship | training 0.55% (<11) or 1% (≥11; BTP includes 0.30% CCCA-BTP); apprenticeship tax 0.59% + 0.09%; CPF-CDD 1% | — | CAPEB | H/M |
| 4l | Other | forfait social 8% on prévoyance (≥11); PEEC 0.45% (≥50) | — | CAPEB | H |
| 4m | RGDU | C = Tmin + Tdelta × [½ × (3 × SMIC_ref_annual ÷ annual gross − 1)]^1.75, capped, rounded to 4 decimals, on cumulative annual pay with monthly regularisation | Tmin 0.0200; Tdelta 0.3781 (<50) or 0.3821 (≥50); SMIC_ref 21,876.40 €/year frozen for 2026; ends at 3 SMIC = 65,629.20 € | service-public F24542; JO décret 2026-509 | H |
| 4n | BTP flat expense deduction (ouvriers) | — | 7% in 2026, falling, ends 2032 | CAPEB | M |
| 5a | Health cover (mutuelle) | collective plan, employer pays ≥50% | — | CSS L911-7 | M |
| 5b | Prévoyance | cadres 1.50% of T1 (employer); PRO BTP ouvriers 2.59%, ETAM 1.85% | contract-specific | CAPEB | M |
| 6 | Withholding at source | personal rate from the DGFiP (through DSN) × net taxable pay; neutral grid if no rate | metropolitan grid from 1 May 2026: <1,635 0%; 1,635 0.5%; 1,698 1.3%; 1,807 2.1%; 1,928 2.9%; 2,060 3.5%; 2,170 4.1%; 2,315 5.3%; 2,738 7.5%; 3,135 9.9%; 3,571 11.9%; 4,019 13.8%; 4,690 15.8%; 5,624 17.9%; 7,037 20%; 8,789 24%; 12,200 28%; 16,523 33%; 25,937 38%; ≥55,558 43% | bofip 11255-PGP | H |
| 7a | Payslip | mandatory mentions, net social amount, withholding rate and amount | simplified model compulsory 1 Jan 2027 | arrêté 11 Aug 2025 (secondary) | M |
| 7b | DSN | monthly per establishment; due the 5th (≥50 employees) or 15th of the next month; event reports (stoppage, end of contract); also feeds the CIBTP | 2026 technical norm not read | net-entreprises | H |
| 7c | Records | payslip copies 5 years; electronic payslips available 50 years | — | L3243-4, D3243-8 | M |
| 8a | Dismissal indemnity | ≥8 months' seniority; ¼ month a year for 10 years, then ⅓; reference = the better of the 12- and 3-month averages | social exemption up to 2 PASS = 96,120 € | service-public F987 | H |
| 8b | End of fixed-term contract | 10% (6% by agreement), with listed exceptions; leave indemnity 10% | — | service-public F40 | H |
| 8c | Final documents | work certificate, balance receipt (can be challenged for 6 months), France Travail certificate through DSN | — | L1234-19 | M |
| A | Apprentices | % of SMIC by age and year (year 1: 27/43/53/100; year 2: 39/51/61/100; year 3: 55/67/78/100); employee contributions exempt up to 50% SMIC (contracts from 1 Mar 2025); income tax exempt up to the annual SMIC | — | service-public F2918 | H |

## For an expert-comptable or BTP payroll specialist to confirm
1. RGDU in a year with three SMIC values, and the BTP rule that uplifts pay and SMIC for leave paid by the caisse.
2. The BTP grids of every region, the cadres amounts, the TP grids, and the zone amounts.
3. Overtime contingents for ouvriers.
4. The employer's own CIBTP rate, and how the leave fund interacts with the RGDU and the DSN.
5. Metropolitan long-distance travel limits, and whether the travel-time allowance is subject to contributions.
6. The actual PRO BTP prévoyance and health rates.
7. The company's AT/MP rate, and the transport levy rate of its commune.
8. The withholding grid for Jan–Apr 2026, and the short-contract allowance (748 or 766 €).
9. BTP night, Sunday and holiday premiums.
10. A possible SMIC rise on 1 Jan 2027, and 2027 rate changes.
11. The exact 2027 payslip model, and the DSN technical norm.

## Sources read
- service-public: F2300, A18916, F24542, F2258, F3053, F987, F40, F2918, F17047
- Journal officiel: décret 2026-509 (fhf.fr copy)
- CAPEB 2026 contribution table
- bofip 11255-PGP
- net-entreprises DSN
- fntp.fr intempéries
- legisocial: overtime, petits déplacements, CCN 1597 illness
- juristique.org: Île-de-France grid
- Tissot: cadres grid, grands déplacements
- **Not reachable:** urssaf.fr, boss.gouv.fr, Légifrance R3243-1.
