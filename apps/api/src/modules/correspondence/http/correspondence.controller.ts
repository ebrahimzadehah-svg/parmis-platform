import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import { z } from 'zod';
import { CLASSIFICATIONS, LETTER_KINDS, URGENCIES } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { CorrespondenceService } from '../application/correspondence.service';

type Reply = { header: (k: string, v: string) => unknown; send: (b: unknown) => unknown };
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const version = z.number().int();
const text = (n: number) => z.string().trim().max(n);
const kind = z.enum(LETTER_KINDS as [string, ...string[]]);
const party = z.strictObject({
  role: z.enum(['to', 'cc', 'from']), name: z.string().trim().min(1).max(200), title: text(100).nullable().optional(), organization: text(200).nullable().optional(),
  email: text(254).nullable().optional(), userId: uuid.nullable().optional(), contactId: uuid.nullable().optional(), answerRequired: z.boolean().optional(),
});
const link = z.strictObject({ kind: z.enum(['reply-to', 'refers-to', 'follows']), letterId: uuid });
const draft = {
  legalEntityId: uuid, projectId: uuid.nullable().optional(), direction: z.enum(['out', 'internal']), kind, lang: z.enum(['fa', 'en', 'fr']).optional(),
  subject: z.string().trim().min(1).max(500), body: z.unknown(), layout: z.unknown().optional(), closing: text(150).nullable().optional(),
  classification: z.enum(CLASSIFICATIONS as [string, ...string[]]).optional(), urgency: z.enum(URGENCIES as [string, ...string[]]).optional(), binding: z.boolean().optional(),
  replyRequired: z.boolean().optional(), dueOn: date.nullable().optional(), parties: z.array(party).max(100), links: z.array(link).max(50).optional(),
  access: z.array(uuid).max(100).optional(), reviewers: z.array(uuid).max(10).optional(), signerId: uuid.nullable().optional(), attachments: z.array(uuid).max(50).optional(),
};
const draftBody = z.strictObject(draft);
const draftUpdate = z.strictObject({ ...draft, expectedVersion: version });
const referral = z.strictObject({ toUserId: uuid, instruction: z.enum(['action', 'info', 'review', 'reply']), note: text(2000).nullable().optional(), dueOn: date.nullable().optional() });
const incoming = {
  legalEntityId: uuid, projectId: uuid.nullable().optional(), kind, subject: z.string().trim().min(1).max(500), senderRef: text(100).nullable().optional(), senderDate: date.nullable().optional(),
  receivedOn: date, receivedVia: z.enum(['hand', 'post', 'registered', 'courier', 'email', 'fax', 'portal']).nullable().optional(), shams: text(60).nullable().optional(),
  classification: z.enum(CLASSIFICATIONS as [string, ...string[]]).optional(), urgency: z.enum(URGENCIES as [string, ...string[]]).optional(), replyRequired: z.boolean().optional(), dueOn: date.nullable().optional(),
  from: party, to: z.array(party).max(50).optional(), links: z.array(link).max(50).optional(), access: z.array(uuid).max(100).optional(),
  scan: z.array(uuid).max(10), attachments: z.array(uuid).max(50).optional(), note: text(4000).nullable().optional(),
};
const incomingBody = z.strictObject({ ...incoming, referrals: z.array(referral).max(20).optional() });
const incomingUpdate = z.strictObject({ ...incoming, expectedVersion: version });
const dispatch = z.strictObject({
  method: z.enum(['hand', 'post', 'registered', 'courier', 'email', 'fax', 'portal']), sentOn: date, recipients: text(1000).nullable().optional(), tracking: text(100).nullable().optional(),
  deliveredOn: date.nullable().optional(), note: text(1000).nullable().optional(), expectedVersion: version,
  email: z.strictObject({ to: z.array(z.string().trim().max(254)).min(1).max(20), cc: z.array(z.string().trim().max(254)).max(20).optional(), subject: z.string().trim().min(1).max(300), text: z.string().max(20000), withAttachments: z.boolean().optional() }).optional(),
});
const settings = z.strictObject({
  letterhead: z.strictObject({ mode: z.enum(['generated', 'image', 'page']), firstPageOnly: z.boolean(), headerFileId: uuid.nullable().optional(), footerFileId: uuid.nullable().optional(), pageFileId: uuid.nullable().optional(), address: text(300).nullable().optional() }),
  layout: z.unknown().optional(), mailFromName: text(150).nullable().optional(), mailReplyTo: z.string().trim().email().max(254).nullable().optional().or(z.literal('').transform(() => null)), replyDays: z.number().int().min(1).max(365).optional(), workingDays: z.boolean().optional(),
});
const stamp = z.strictObject({ legalEntityId: uuid, name: z.string().trim().min(1).max(150), active: z.boolean().optional(), fileId: uuid.nullable().optional() });
const signatory = z.strictObject({ legalEntityId: uuid, userId: uuid, title: text(150).nullable().optional(), mayBind: z.boolean().optional(), validFrom: date.nullable().optional(), validTo: date.nullable().optional(), stampId: uuid.nullable().optional(), active: z.boolean().optional(), fileId: uuid.nullable().optional() });
const series = z.strictObject({ legalEntityId: uuid, projectId: uuid.nullable().optional(), direction: z.enum(['out', 'in', 'internal']), pattern: z.string().trim().min(1).max(60), reset: z.enum(['never', 'year', 'month']) });
const contact = z.strictObject({ name: z.string().trim().min(1).max(200), title: text(100).nullable().optional(), organization: text(200).nullable().optional(), email: text(254).nullable().optional(), phone: text(40).nullable().optional(), address: text(500).nullable().optional() });
const listQuery = z.strictObject({ box: z.enum(['all', 'action', 'sign', 'drafts', 'dispatch', 'awaiting-us', 'awaiting-them', 'overdue']).optional(), direction: z.enum(['out', 'in', 'internal']).optional(), legalEntityId: uuid.optional(), projectId: uuid.optional(), q: z.string().max(200).optional(), from: date.optional(), to: date.optional() });
const v = z.strictObject({ expectedVersion: version });

const send = (reply: Reply, f: { name: string; mime?: string; bytes: Uint8Array }, inline = false) => {
  reply.header('content-type', f.mime ?? 'application/pdf');
  reply.header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
  reply.header('cache-control', 'private, no-store');
  reply.header('content-security-policy', "default-src 'none'; sandbox");
  return reply.send(Buffer.from(f.bytes));
};

/* Correspondence and secretariat (ADR-094): the service checks the rights at the letter's place and its sight */
@Controller('v1/correspondence')
export class CorrespondenceController {
  constructor(@Inject(CorrespondenceService) private readonly cor: CorrespondenceService) {}

  @Get('places') @Authenticated() places(@Ctx() ctx: RequestContext) { return this.cor.places(ctx); }
  @Get('letters') @Authenticated() list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) { return this.cor.list(ctx, q as never); }
  @Post('letters') @Authenticated() @HttpCode(201) create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(draftBody)) b: z.infer<typeof draftBody>) { return this.cor.createDraft(ctx, b as never); }
  @Post('letters/preview') @Authenticated() @HttpCode(200)
  async preview(@Ctx() ctx: RequestContext, @Body(new ZodPipe(draftBody)) b: z.infer<typeof draftBody>, @Res() reply: Reply) { return send(reply, { name: 'preview.pdf', bytes: await this.cor.preview(ctx, b as never) }, true); }
  @Post('incoming') @Authenticated() @HttpCode(201) register(@Ctx() ctx: RequestContext, @Body(new ZodPipe(incomingBody)) b: z.infer<typeof incomingBody>) { return this.cor.registerIncoming(ctx, b as never); }
  @Put('incoming/:id') @Authenticated() @HttpCode(204) async correct(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(incomingUpdate)) b: z.infer<typeof incomingUpdate>) { await this.cor.updateIncoming(ctx, id, b as never); }
  @Get('letters/:id') @Authenticated() get(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.cor.get(ctx, id); }
  @Put('letters/:id') @Authenticated() @HttpCode(204) async update(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(draftUpdate)) b: z.infer<typeof draftUpdate>) { await this.cor.updateDraft(ctx, id, b as never); }
  @Post('letters/:id/submit') @Authenticated() @HttpCode(204) async submit(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(v)) b: z.infer<typeof v>) { await this.cor.submit(ctx, id, b.expectedVersion); }
  @Post('letters/:id/review') @Authenticated() @HttpCode(204) async review(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ approve: z.boolean(), note: text(1000).nullable().optional(), expectedVersion: version }))) b: { approve: boolean; note?: string | null; expectedVersion: number }) { await this.cor.review(ctx, id, b); }
  @Post('letters/:id/sign') @Authenticated() sign(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(v)) b: z.infer<typeof v>) { return this.cor.sign(ctx, id, b.expectedVersion); }
  @Post('letters/:id/referrals') @Authenticated() @HttpCode(204) async refer(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(referral)) b: z.infer<typeof referral>) { await this.cor.refer(ctx, id, b); }
  @Post('referrals/:id/done') @Authenticated() @HttpCode(204) async done(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ note: text(2000).nullable().optional() }))) b: { note?: string | null }) { await this.cor.referralDone(ctx, id, b.note ?? null); }
  @Post('letters/:id/dispatch') @Authenticated() dispatch(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(dispatch)) b: z.infer<typeof dispatch>) { return this.cor.dispatch(ctx, id, b); }
  @Post('letters/:id/close') @Authenticated() @HttpCode(204) async close(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(v)) b: z.infer<typeof v>) { await this.cor.close(ctx, id, b.expectedVersion); }
  @Post('letters/:id/void') @Authenticated() @HttpCode(204) async void(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(5).max(1000), expectedVersion: version }))) b: { reason: string; expectedVersion: number }) { await this.cor.void(ctx, id, b.reason, b.expectedVersion); }
  @Post('letters/:id/discard') @Authenticated() @HttpCode(204) async discard(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(v)) b: z.infer<typeof v>) { await this.cor.discard(ctx, id, b.expectedVersion); }
  @Get('letters/:id/pdf') @Authenticated()
  async pdf(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ bundle: z.enum(['0', '1']).optional(), inline: z.enum(['0', '1']).optional() }))) q: { bundle?: string; inline?: string }, @Res() reply: Reply) {
    const f = await this.cor.pdf(ctx, id, q.bundle === '1');
    if (f.skipped.length) reply.header('x-pax-skipped', encodeURIComponent(f.skipped.join('|')).slice(0, 2000));
    return send(reply, f, q.inline === '1');
  }
  @Get('letters/:id/files/:fid') @Authenticated()
  async file(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Param('fid', new ZodPipe(uuid)) fid: string, @Res() reply: Reply) { return send(reply, await this.cor.file(ctx, id, fid)); }
  @Post('scans') @Authenticated() @HttpCode(201) scans(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ fileIds: z.array(uuid).min(1).max(40), title: z.string().trim().min(1).max(200) }))) b: { fileIds: string[]; title: string }) { return this.cor.scansToPdf(ctx, b.fileIds, b.title); }

  @Get('settings/:le') @Authenticated() settings(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.cor.settings(ctx, le); }
  @Put('settings/:le') @Authenticated() @HttpCode(204) async saveSettings(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(settings)) b: z.infer<typeof settings>) { await this.cor.saveSettings(ctx, le, b as never); }
  @Get('settings/:le/files/:kind/:owner/:fid') @Authenticated()
  async settingsFile(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('kind', new ZodPipe(z.enum(['letterhead', 'stamp', 'signatory']))) kind: 'letterhead' | 'stamp' | 'signatory', @Param('owner', new ZodPipe(uuid)) owner: string, @Param('fid', new ZodPipe(uuid)) fid: string, @Res() reply: Reply) {
    return send(reply, await this.cor.settingsFile(ctx, le, kind, owner, fid), true);
  }
  @Post('stamps') @Authenticated() @HttpCode(201) addStamp(@Ctx() ctx: RequestContext, @Body(new ZodPipe(stamp)) b: z.infer<typeof stamp>) { return this.cor.saveStamp(ctx, b); }
  @Put('stamps/:id') @Authenticated() changeStamp(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(stamp)) b: z.infer<typeof stamp>) { return this.cor.saveStamp(ctx, { ...b, id }); }
  @Post('signatories') @Authenticated() @HttpCode(201) addSignatory(@Ctx() ctx: RequestContext, @Body(new ZodPipe(signatory)) b: z.infer<typeof signatory>) { return this.cor.saveSignatory(ctx, b); }
  @Put('signatories/:id') @Authenticated() changeSignatory(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(signatory)) b: z.infer<typeof signatory>) { return this.cor.saveSignatory(ctx, { ...b, id }); }
  @Put('numbering') @Authenticated() @HttpCode(204) async numbering(@Ctx() ctx: RequestContext, @Body(new ZodPipe(series)) b: z.infer<typeof series>) { await this.cor.saveSeries(ctx, b); }
  @Get('contacts') @Authenticated() contacts(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ q: z.string().max(100).optional() }))) q: { q?: string }) { return this.cor.contacts(ctx, q.q); }
  @Post('contacts') @Authenticated() @HttpCode(201) addContact(@Ctx() ctx: RequestContext, @Body(new ZodPipe(contact)) b: z.infer<typeof contact>) { return this.cor.saveContact(ctx, b); }
  @Put('contacts/:id') @Authenticated() changeContact(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(contact)) b: z.infer<typeof contact>) { return this.cor.saveContact(ctx, { ...b, id }); }
}
