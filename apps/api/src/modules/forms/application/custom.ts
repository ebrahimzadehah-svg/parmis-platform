/* A company's own forms (F-2) read as templates: the published version's settings and fields make a FormTemplate, so
   the rest of the forms service treats a built form like a ready-made one. A submission reads its pinned version. */
import type { Kysely } from 'kysely';
import { CUSTOM_PREFIX, FORM_TEMPLATES, customForm, formTemplate, isCustomForm, type CustomFormSettings, type FormDefinition, type FormTemplate } from '@pax/domain';
import { ProblemException } from '../../../kernel/problem';

export type Form = FormTemplate & { custom: boolean; personnel: boolean };
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');

/* personnel forms: seen only by HR and management besides the person and the approvers */
export const PERSONNEL = new Set(FORM_TEMPLATES.filter((t) => t.owner === 'hr').map((t) => t.key));

/* the form as published now (a new submission); an archived company form takes no new submissions */
export async function currentForm(db: Kysely<any>, key: string, forNew = false): Promise<Form> {
  if (!isCustomForm(key)) { const t = formTemplate(key); if (!t) throw notFound(); return { ...t, custom: false, personnel: PERSONNEL.has(key) }; }
  const d = await db.selectFrom('frm_definitions').select(['status', 'current_version_id']).where('key', '=', key).executeTakeFirst();
  if (!d?.current_version_id || (forNew && d.status !== 'active')) throw notFound();
  return versionForm(db, key, d.current_version_id);
}

/* the form as the submission's pinned version published it */
export async function versionForm(db: Kysely<any>, key: string, versionId: Buffer): Promise<Form> {
  if (!isCustomForm(key)) return currentForm(db, key);
  const v = await db.selectFrom('frm_versions').select(['schema', 'settings']).where('id', '=', versionId).executeTakeFirstOrThrow();
  const s = json<CustomFormSettings>(v.settings);
  return { ...customForm(key, s, json<FormDefinition>(v.schema)), custom: true, personnel: !!s.personnel };
}

/* codes and personnel flags of the company's published forms (register titles and the personnel rule in lists) */
export async function companyForms(db: Kysely<any>): Promise<{ codes: Map<string, string>; personnel: Set<string> }> {
  const rows = await db.selectFrom('frm_definitions').select(['key', 'settings']).where('origin', '=', 'custom').where('settings', 'is not', null).execute();
  const codes = new Map<string, string>(); const personnel = new Set(PERSONNEL);
  for (const r of rows) { const s = json<CustomFormSettings>(r.settings); codes.set(r.key, s.code); if (s.personnel) personnel.add(r.key); }
  return { codes, personnel };
}

export const codeOf = (key: string, codes: Map<string, string>) => (isCustomForm(key) ? codes.get(key) ?? '' : formTemplate(key)?.code ?? '');
export { CUSTOM_PREFIX };
