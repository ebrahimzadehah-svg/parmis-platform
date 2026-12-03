/* Forms in the web app (PHASE6_PLAN 6.2; docs/modules/forms.md): the catalogue of ready-made forms (loaded once per
   company), the shapes the API returns, and small helpers shared by the register, the editor and the form page. */
import type { Tone } from '@pax/ui';
import type { ClientKind, FieldDef, FormDefinition, FormGroup, Localized } from '@pax/domain';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useReady } from '@/lib/session';

export interface CatalogueForm {
  key: string; code: string; group: FormGroup; owner: string; scope: 'project' | 'either'; name: Localized; approval: boolean;
  client: { kind: ClientKind; dueDays: number } | null; incoming: boolean; personnel: boolean; requester: Localized;
  /* ADR-056: a personal request any employee files for themselves */
  selfService?: boolean;
  stages: { key: string; label: Localized }[]; extraSignatures: Localized[]; titleFields: string[]; definition: FormDefinition;
  /* a form the company built (F-2) */
  custom?: boolean;
}
export type ActionStatus = 'open' | 'done' | 'cancelled';
export interface ActionItem {
  id: string; what: string; owner: { userId: string | null; name: string | null }; due: string | null; status: ActionStatus;
  overdue: boolean; note: string | null; closedAt: string | null; closedBy: string | null; version: number;
  submission: { id: string; form: string; code: string; number: string | null; revision: number; title: string };
  projectId: string | null; operationalUnitId: string | null; can: { update: boolean; manage: boolean };
}
export const ACTION_TONE: Record<ActionStatus, Tone> = { open: 'info', done: 'success', cancelled: 'neutral' };
export type FormStatus = 'draft' | 'in_approval' | 'returned' | 'approved' | 'rejected' | 'final' | 'voided';
export interface SubmissionSummary {
  id: string; form: string; code: string; number: string | null; revision: number; title: string; status: FormStatus;
  projectId: string | null; operationalUnitId?: string | null; createdBy: string; createdAt: string; submittedAt: string | null; decidedAt: string | null; stage: string | null; stageDue: string | null;
  client: { status: 'sent' | 'closed' | 'revise' | null; sentOn: string | null; dueOn: string | null; overdue: boolean; result: string | null; sentRef?: string | null; answeredOn?: string | null; answerRef?: string | null };
  archive?: { no: string | null; date: string | null };
  amount: number | null; currency: string | null; version: number;
}
export interface FileRef { id: string; name: string; mime: string; kind: string; size: number; uploadedAt: string | null; uploadedBy: string | null; role?: string }
export interface SubmissionDetail extends SubmissionSummary {
  data: Record<string, unknown>; schema: FormDefinition; returnReason: string | null; voidReason: string | null;
  client: SubmissionSummary['client'] & { sentRef: string | null; answer: string | null; answeredOn: string | null; answerRef: string | null };
  previousId: string | null; supersededBy: string | null;
  files: FileRef[]; signed: FileRef[]; archive: { no: string | null; date: string | null };
  actions: ActionItem[]; formInfo: { custom: boolean; name: Localized; approval: boolean; requester: Localized };
  request: null | {
    id: string; status: string; round: number; currentStage: string | null; due: string | null;
    route: { key: string; name: string; kind: string; skipped: boolean | string | null; groups: { label: string; members: string[]; fallback?: boolean }[] }[];
    history: { seq: number; round: number; stage: string | null; action: string; actor: string; onBehalfOf: string | null; comment: string | null; reason: string | null; at: string }[];
  };
  names: Record<string, string | null>;
  can: { edit: boolean; submit: boolean; withdraw: boolean; void: boolean; remove: boolean; send: boolean; answer: boolean; revise: boolean; archive?: boolean };
}

let cache: { tenant: string; items: CatalogueForm[] } | null = null;
/* after the builder publishes or archives a form */
export function clearFormCatalogue() { cache = null; }
export function useFormCatalogue() {
  const { ready } = useReady();
  const tenant = ready.company.tenantId;
  return useResource(async (signal) => {
    if (cache?.tenant === tenant) return cache.items;
    const r = await api<{ items: CatalogueForm[] }>('GET', '/forms/catalogue', { signal, quiet: true });
    cache = { tenant, items: r.items };
    return r.items;
  }, [tenant], ['form-catalogue']);
}

export const loc = (l: Localized | undefined, lang: string) => (l ? (l as Record<string, string>)[lang] || l.en : '');

export const STATUS_TONE: Record<FormStatus, Tone> = { draft: 'neutral', in_approval: 'info', returned: 'warning', approved: 'success', rejected: 'danger', final: 'success', voided: 'neutral' };
export const CLIENT_TONE: Record<'sent' | 'closed' | 'revise', Tone> = { sent: 'info', closed: 'success', revise: 'warning' };

export const numberOf = (s: { number: string | null; revision: number }) => (s.number ? `${s.number}${s.revision ? ` Rev.${s.revision}` : ''}` : null);

/* fields that hold data (sections are only headings) */
export const dataFields = (def: FormDefinition): FieldDef[] => def.fields.filter((f) => f.type !== 'section');
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
