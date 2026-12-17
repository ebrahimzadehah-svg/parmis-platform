/* Module catalogue: the closed list of module identifiers and table prefixes
   (CONVENTIONS section 1). Changing this list requires an ADR. */

export const MODULE_KINDS = ['platform', 'shared-service', 'business'] as const;
export type ModuleKind = (typeof MODULE_KINDS)[number];

interface CatalogueEntry { readonly kind: ModuleKind; readonly prefix: string }

export const MODULE_CATALOGUE = {
  platform: { kind: 'platform', prefix: 'plat_' },
  identity: { kind: 'platform', prefix: 'idn_' },
  'company-core': { kind: 'platform', prefix: 'core_' },
  /* ADR-028: Platform Owner Console (HTTP only; its tables are plat_ in the platform module; cns_ reserved) */
  console: { kind: 'platform', prefix: 'cns_' },

  workflow: { kind: 'shared-service', prefix: 'wf_' },
  forms: { kind: 'shared-service', prefix: 'frm_' },
  /* ADR-056: staff services (personal requests, line managers, the leave register); the paid HR module builds on it */
  staff: { kind: 'shared-service', prefix: 'stf_' },
  numbering: { kind: 'shared-service', prefix: 'num_' },
  documents: { kind: 'shared-service', prefix: 'doc_' },
  notification: { kind: 'shared-service', prefix: 'ntf_' },
  calendar: { kind: 'shared-service', prefix: 'cal_' },
  fx: { kind: 'shared-service', prefix: 'fx_' },
  'import-export': { kind: 'shared-service', prefix: 'imx_' },
  reporting: { kind: 'shared-service', prefix: 'rpt_' },
  search: { kind: 'shared-service', prefix: 'srch_' },
  audit: { kind: 'shared-service', prefix: 'aud_' },
  localization: { kind: 'shared-service', prefix: 'loc_' },
  jobs: { kind: 'shared-service', prefix: 'job_' },
  /* ADR-088, ADR-098: the gateway of statutory e-documents (Iran's tax system, later France's platforms): one record per
     document with its chain, batches and receipts; the module that owns the document decides who may act */
  edoc: { kind: 'shared-service', prefix: 'edoc_' },
  /* ADR-054: the library (templates, checklists, forms, procedures… and industry solution packs); its global content is
     control-plane data of the platform module (plat_lib_*), its company content is lib_ */
  library: { kind: 'shared-service', prefix: 'lib_' },
  /* ADR-019: shared AI layer; reserved now (PR-09), built in the AI stages */
  ai: { kind: 'shared-service', prefix: 'ai_' },

  'project-controls': { kind: 'business', prefix: 'pc_' },
  site: { kind: 'business', prefix: 'site_' },
  engineering: { kind: 'business', prefix: 'eng_' },
  procurement: { kind: 'business', prefix: 'prc_' },
  contracts: { kind: 'business', prefix: 'con_' },
  subcontracts: { kind: 'business', prefix: 'sub_' },
  finance: { kind: 'business', prefix: 'fin_' },
  hr: { kind: 'business', prefix: 'hr_' },
  equipment: { kind: 'business', prefix: 'eqp_' },
  'hse-quality': { kind: 'business', prefix: 'hse_' },
  /* ADR-049: quality assurance and control, apart from health and safety */
  quality: { kind: 'business', prefix: 'qc_' },
  /* ADR-025: risk management and process safety */
  risk: { kind: 'business', prefix: 'risk_' },
  correspondence: { kind: 'business', prefix: 'cor_' },
  'company-management': { kind: 'business', prefix: 'cm_' },
  /* ADR-029: reserved for the product taxonomy (no code yet; availability 'planned' in plat_modules) */
  inventory: { kind: 'business', prefix: 'inv_' },
  manufacturing: { kind: 'business', prefix: 'mfg_' },
  sales: { kind: 'business', prefix: 'sal_' },
  energy: { kind: 'business', prefix: 'enr_' },
  analytics: { kind: 'business', prefix: 'anl_' },
  /* ADR-043: modules with a data domain of their own (no code yet; 'planned' in plat_modules). Advanced portfolio
     management (basic portfolios are in company-core), document control (separate from engineering and from the file
     service), and the industry extensions power generation, international trade and retail/POS. */
  portfolio: { kind: 'business', prefix: 'pf_' },
  'document-control': { kind: 'business', prefix: 'dc_' },
  'power-generation': { kind: 'business', prefix: 'pg_' },
  trade: { kind: 'business', prefix: 'trd_' },
  retail: { kind: 'business', prefix: 'rtl_' },
} as const satisfies Record<string, CatalogueEntry>;

export type ModuleId = keyof typeof MODULE_CATALOGUE;
export const MODULE_IDS = Object.keys(MODULE_CATALOGUE) as ModuleId[];

/* Internal infrastructure tables (outbox, inbox, idempotency, jobs queue) */
export const SYSTEM_PREFIX = 'sys_';

/* Control-plane modules: their tables are not tenant-scoped by the data layer (CONVENTIONS section 2) */
export const CONTROL_PLANE_MODULES: readonly ModuleId[] = ['platform', 'identity'];

export const isModuleId = (v: string): v is ModuleId => Object.hasOwn(MODULE_CATALOGUE, v);
