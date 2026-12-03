/* The form builder (F-2; docs/modules/forms.md 4): forms a company makes itself. A form has a working draft (fields and
   settings) that only the builders see, and published versions that never change: every submission is pinned to the
   version it was filled in with, so a later change never alters a form already written. A form starts empty, from a
   ready-made form or as a copy of another company form; its approval route is forms.custom.<key> in the route editor.
   Only holders of forms.definition.manage for the whole company build forms (sensitive: it decides what people sign). */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  CUSTOM_PREFIX, FORM_TEMPLATES, canonicalJson, checkFormDefinition, checkFormSettings, customRequestType, formTemplate, isCustomForm,
  type CustomFormSettings, type FormDefinition, type Localized,
} from '@pax/domain';
import type { CreateDefinitionBody, RequestContext, SaveDraftBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';
import { OutboxService } from '../../jobs/public-api';
import { LibraryService } from '../../library/public-api';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
interface Draft { schema: FormDefinition; settings: CustomFormSettings }

@Injectable()
export class BuilderService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(LibraryService) private readonly library: LibraryService,
  ) {}

  /* C-2b: the fields of a ready-made form as the company has it now: its own version once used, otherwise the library's
     current version (what a first use would adopt), otherwise the build's. A copy starts from these, and keeps their
     fingerprint so the builder can say when the form it started from has changed since. */
  private async sourceOf(db: Kysely<any>, templateKey: string, offered?: Map<string, unknown>): Promise<FormDefinition | null> {
    const own = await db.selectFrom('frm_definitions as d').innerJoin('frm_versions as v', 'v.id', 'd.current_version_id').select('v.schema').where('d.key', '=', templateKey).where('d.origin', '=', 'template').executeTakeFirst();
    if (own) return json<FormDefinition>(own.schema);
    const lib = (offered ?? await this.library.currentForms().catch(() => new Map<string, unknown>())).get(`form.${templateKey}`) as { definition?: FormDefinition } | undefined;
    return lib?.definition ?? formTemplate(templateKey)?.definition ?? null;
  }
  private static fingerprint(d: FormDefinition): string { return createHash('sha256').update(canonicalJson(d)).digest('hex'); }

  private async gate(ctx: RequestContext): Promise<{ db: Kysely<any>; me: string }> {
    if (ctx.actor.kind !== 'user') throw new ProblemException(403, 'permission-denied', 'Forms are built by people');
    await this.authz.assert(ctx, 'forms.definition.manage', COMPANY);
    return { db: this.database.tenant(ctx), me: ctx.actor.userId };
  }

  private async row(db: Kysely<any>, key: string, lock = false): Promise<Row> {
    if (!isCustomForm(key)) throw notFound();
    let q = db.selectFrom('frm_definitions').selectAll().where('key', '=', key).where('origin', '=', 'custom');
    if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst();
    if (!r) throw notFound();
    return r;
  }

  async list(ctx: RequestContext) {
    const { db } = await this.gate(ctx);
    const rows = await db.selectFrom('frm_definitions as d').leftJoin('frm_versions as v', 'v.id', 'd.current_version_id')
      .select(['d.key', 'd.status', 'd.name_i18n', 'd.code', 'd.draft', 'd.settings', 'd.updated_at', 'v.version_no', 'v.published_at', 'd.template_key', 'd.template_hash']).where('d.origin', '=', 'custom').orderBy('d.updated_at', 'desc').execute();
    /* C-2b: a copy of a ready-made form whose source has a newer version since the copy says so */
    const offered = await this.library.currentForms().catch(() => new Map<string, unknown>());
    const updated = new Map<string, string>();
    for (const r of rows) if (r.template_key && r.template_hash) {
      const src = await this.sourceOf(db, r.template_key as string, offered);
      if (src && BuilderService.fingerprint(src) !== String(r.template_hash).trim()) updated.set(r.key as string, r.template_key as string);
    }
    const counts = await db.selectFrom('frm_submissions').select(['form_key', (eb) => eb.fn.countAll<string>().as('n')]).where('form_key', 'like', `${CUSTOM_PREFIX}%`).groupBy('form_key').execute();
    return {
      items: rows.map((r) => {
        const draft = r.draft ? json<Draft>(r.draft) : null;
        const pub = r.settings ? json<CustomFormSettings>(r.settings) : null;
        return {
          key: r.key, status: r.status as 'active' | 'archived', name: (pub ?? draft?.settings)?.name ?? json<Localized>(r.name_i18n), code: (pub ?? draft?.settings)?.code ?? r.code,
          version: r.version_no ? Number(r.version_no) : 0, publishedAt: iso(r.published_at), draft: !!draft, updatedAt: iso(r.updated_at),
          approval: (pub ?? draft?.settings)?.approval ?? false, source: r.template_key ? { template: r.template_key as string, updated: updated.has(r.key as string) } : null, submissions: Number(counts.find((c) => c.form_key === r.key)?.n ?? 0), requestType: customRequestType(r.key),
        };
      }),
      templates: FORM_TEMPLATES.map((t) => ({ key: t.key, code: t.code, name: t.name, group: t.group })),
    };
  }

  async get(ctx: RequestContext, key: string) {
    const { db } = await this.gate(ctx);
    const r = await this.row(db, key);
    const versions = await db.selectFrom('frm_versions').select(['version_no', 'published_at', 'published_by']).where('definition_id', '=', r.id).orderBy('version_no', 'desc').execute();
    const current = r.current_version_id ? await db.selectFrom('frm_versions').select(['schema', 'settings', 'version_no']).where('id', '=', r.current_version_id).executeTakeFirst() : null;
    const draft = r.draft ? json<Draft>(r.draft) : null;
    const names = await this.identity.namesOf([...new Set(versions.map((v) => v.published_by).filter(Boolean).map((b) => fromBin(b)))]);
    const used = await db.selectFrom('frm_submissions').select((eb) => eb.fn.countAll<string>().as('n')).where('definition_id', '=', r.id).executeTakeFirst();
    const work = draft ?? (current ? { schema: json<FormDefinition>(current.schema), settings: json<CustomFormSettings>(current.settings) } : null);
    return {
      key, status: r.status, version: Number(r.version), requestType: customRequestType(key), submissions: Number(used?.n ?? 0),
      draft, published: current ? { version: Number(current.version_no), schema: json<FormDefinition>(current.schema), settings: json<CustomFormSettings>(current.settings) } : null,
      issues: work ? await this.issues(db, key, work) : [],
      versions: versions.map((v) => ({ version: Number(v.version_no), publishedAt: iso(v.published_at), publishedBy: v.published_by ? names.get(fromBin(v.published_by))?.displayName ?? null : null })),
    };
  }

  /* what keeps a draft from being published (the same checks as the browser, plus a code free in the company) */
  private async issues(db: Kysely<any>, key: string, d: Draft): Promise<string[]> {
    const out = [...checkFormDefinition(d.schema), ...checkFormSettings(d.settings, d.schema)];
    const others = await db.selectFrom('frm_definitions').select(['key', 'settings', 'draft']).where('origin', '=', 'custom').where('key', '!=', key).execute();
    if (others.some((o) => (o.settings && json<CustomFormSettings>(o.settings).code === d.settings.code))) out.push('settings.code: taken');
    return [...new Set(out)];
  }

  /* a new form: empty, from a ready-made form, or a copy of another company form */
  async create(ctx: RequestContext, b: CreateDefinitionBody): Promise<{ key: string }> {
    const { db, me } = await this.gate(ctx);
    const key = `${CUSTOM_PREFIX}${b.code.toLowerCase()}`;
    if (FORM_TEMPLATES.some((t) => t.code === b.code)) throw new ProblemException(409, 'conflict', 'This code belongs to a ready-made form', {}, [{ path: 'code', message: 'taken' }]);
    let schema: FormDefinition = { schemaVersion: 1, fields: [{ key: 'subject', type: 'text', label: { fa: 'موضوع', en: 'Subject', fr: 'Objet' }, required: true }] };
    let base: Partial<CustomFormSettings> = {};
    if (b.from?.template) {
      const t = formTemplate(b.from.template); if (!t) throw notFound();
      schema = structuredClone((await this.sourceOf(db, t.key)) ?? t.definition);
      base = { group: t.group, scope: t.scope, approval: t.approval, personnel: t.owner === 'hr', titleFields: t.titleFields.filter((k) => schema.fields.some((f) => f.key === k && f.type !== 'table')), requester: t.requester };
    } else if (b.from?.form) {
      const o = await this.row(db, b.from.form);
      const src: Draft | null = o.draft ? json<Draft>(o.draft) : o.current_version_id ? await db.selectFrom('frm_versions').select(['schema', 'settings']).where('id', '=', o.current_version_id).executeTakeFirst().then((v) => v && { schema: json<FormDefinition>(v.schema), settings: json<CustomFormSettings>(v.settings) }) as Draft | null : null;
      if (src) { schema = structuredClone(src.schema); base = { ...src.settings }; }
    }
    const settings: CustomFormSettings = {
      group: 'internal', scope: 'either', approval: true, personnel: false, titleFields: schema.fields.some((f) => f.key === 'subject') ? ['subject'] : [], requester: { fa: 'درخواست‌کننده', en: 'Requested by', fr: 'Demandeur' },
      ...base, name: b.name, code: b.code, description: b.description ?? null,
    };
    const id = uuidv7();
    try {
      await db.insertInto('frm_definitions').values({
        id: toBin(id), key, origin: 'custom', template_key: b.from?.template ?? null, template_hash: b.from?.template ? BuilderService.fingerprint(schema) : null, code: b.code, name_i18n: JSON.stringify(b.name), status: 'active',
        draft: JSON.stringify({ schema, settings }), created_by: toBin(me), updated_by: toBin(me),
      }).execute();
    } catch (e) {
      if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'A company form already has this code', {}, [{ path: 'code', message: 'taken' }]);
      throw e;
    }
    await this.audit.record(db, ctx, { action: 'forms.definition.created', objectModule: 'forms', objectType: 'definition', objectId: id, changes: { key, code: b.code, from: b.from ?? null } });
    return { key };
  }

  /* the working draft: kept even when it does not pass the checks yet (they are answered, publishing waits for them) */
  async saveDraft(ctx: RequestContext, key: string, b: SaveDraftBody): Promise<{ version: number; issues: string[] }> {
    const { db, me } = await this.gate(ctx);
    return db.transaction().execute(async (trx) => {
      const r = await this.row(trx, key, true);
      if (Number(r.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Someone else changed this form meanwhile; reload');
      const d: Draft = { schema: b.schema as unknown as FormDefinition, settings: b.settings as CustomFormSettings };
      await trx.updateTable('frm_definitions').set((eb) => ({ draft: JSON.stringify(d), updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      return { version: Number(r.version) + 1, issues: await this.issues(trx, key, d) };
    });
  }

  async discardDraft(ctx: RequestContext, key: string, expectedVersion: number): Promise<{ version: number }> {
    const { db, me } = await this.gate(ctx);
    return db.transaction().execute(async (trx) => {
      const r = await this.row(trx, key, true);
      if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Someone else changed this form meanwhile; reload');
      if (!r.current_version_id) throw new ProblemException(409, 'invalid-state', 'A form never published has only its draft; archive it instead');
      await trx.updateTable('frm_definitions').set((eb) => ({ draft: null, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      return { version: expectedVersion + 1 };
    });
  }

  /* the draft becomes the next version; submissions already written keep theirs */
  async publish(ctx: RequestContext, key: string, expectedVersion: number): Promise<{ version: number; formVersion: number }> {
    const { db, me } = await this.gate(ctx);
    return db.transaction().execute(async (trx) => {
      const r = await this.row(trx, key, true);
      if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Someone else changed this form meanwhile; reload');
      if (!r.draft) throw new ProblemException(409, 'invalid-state', 'Nothing to publish: the draft is the published version');
      const d = json<Draft>(r.draft);
      const issues = await this.issues(trx, key, d);
      if (issues.length) throw new ProblemException(422, 'definition-invalid', 'The form is not ready to publish', {}, issues.map((i) => ({ path: i.split(':')[0]!, message: i.split(': ')[1] ?? i })));
      const last = await trx.selectFrom('frm_versions').select((eb) => eb.fn.max('version_no').as('n')).where('definition_id', '=', r.id).executeTakeFirst();
      const no = Number(last?.n ?? 0) + 1;
      const vid = toBin(uuidv7());
      const now = instant(new Date());
      await trx.insertInto('frm_versions').values({ id: vid, definition_id: r.id, version_no: no, schema: JSON.stringify(d.schema), settings: JSON.stringify(d.settings), published_by: toBin(me), published_at: now, created_by: toBin(me) }).execute();
      await trx.updateTable('frm_definitions').set((eb) => ({
        current_version_id: vid, draft: null, settings: JSON.stringify(d.settings), code: d.settings.code, name_i18n: JSON.stringify(d.settings.name), updated_by: toBin(me), updated_at: now, version: eb('version', '+', 1),
      })).where('id', '=', r.id).execute();
      const id = fromBin(r.id);
      await this.audit.record(trx, ctx, { action: 'forms.definition.published', objectModule: 'forms', objectType: 'definition', objectId: id, changes: { key, version: no, fields: d.schema.fields.length, approval: d.settings.approval } });
      await this.outbox.publish(trx, ctx, { type: 'forms.definition.published', aggregateType: 'definition', aggregateId: id, payload: { key, version: no } });
      return { version: expectedVersion + 1, formVersion: no };
    });
  }

  /* an archived form takes no new submissions; the ones written stay readable */
  async setStatus(ctx: RequestContext, key: string, status: 'active' | 'archived', expectedVersion: number): Promise<{ version: number }> {
    const { db, me } = await this.gate(ctx);
    return db.transaction().execute(async (trx) => {
      const r = await this.row(trx, key, true);
      if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'Someone else changed this form meanwhile; reload');
      await trx.updateTable('frm_definitions').set((eb) => ({ status, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: `forms.definition.${status === 'active' ? 'restored' : 'archived'}`, objectModule: 'forms', objectType: 'definition', objectId: fromBin(r.id), changes: { key } });
      return { version: expectedVersion + 1 };
    });
  }
}
