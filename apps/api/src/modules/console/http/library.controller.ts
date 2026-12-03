/* Console: the global PAX library (ADR-054 T-7), governed here and independent of software releases. Written by one
   person, reviewed by someone else, published by a third (an owner); every step is in plat_staff_events. Viewers read;
   operators write drafts, review and record specialist reviews; owners publish and retire. */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { libraryDraftBody, libraryGlobalItemBody, librarySpecialistReviewBody, libraryStepBody, type LibraryDraftBody, type LibraryGlobalItemBody, type LibrarySpecialistReviewBody, type LibraryStepBody } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { CurrentSession, type RequestSession } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { GlobalLibraryService, StaffService } from '../../platform/public-api';
import { LibraryService } from '../../library/public-api';
import { ConsoleAccess } from '../application/access';

const key = new ZodPipe(z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/).max(80));
const versionNo = new ZodPipe(z.coerce.number().int().min(1).max(100_000));

@Controller('v1/console/library')
export class LibraryConsoleController {
  constructor(
    @Inject(GlobalLibraryService) private readonly library: GlobalLibraryService,
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(ConsoleAccess) private readonly access: ConsoleAccess,
    @Inject(LibraryService) private readonly companies: LibraryService,
  ) {}

  @Get() @Authenticated()
  async list(@CurrentSession() s: RequestSession) { await this.access.require(s.userId, 'viewer'); return { items: await this.library.list() }; }

  @Get(':key') @Authenticated()
  async item(@CurrentSession() s: RequestSession, @Param('key', key) k: string) { await this.access.require(s.userId, 'viewer'); return this.library.item(k); }

  @Post() @Authenticated() @HttpCode(201)
  async create(@CurrentSession() s: RequestSession, @Body(new ZodPipe(libraryGlobalItemBody)) b: LibraryGlobalItemBody) {
    await this.access.require(s.userId, 'operator');
    const r = await this.library.createItem(b, s.userId);
    await this.staff.record(s.userId, 'library-item-created', { key: b.key, category: b.category });
    return r;
  }

  @Put(':key/draft') @Authenticated()
  async draft(@CurrentSession() s: RequestSession, @Param('key', key) k: string, @Body(new ZodPipe(libraryDraftBody)) b: LibraryDraftBody) {
    await this.access.require(s.userId, 'operator');
    const r = await this.library.saveDraft(k, b, s.userId);
    await this.staff.record(s.userId, 'library-draft-saved', { key: k, version: r.versionNo, issues: r.issues.length });
    return r;
  }

  @Post(':key/versions/:no/step') @Authenticated() @HttpCode(200)
  async step(@CurrentSession() s: RequestSession, @Param('key', key) k: string, @Param('no', versionNo) no: number, @Body(new ZodPipe(libraryStepBody)) b: LibraryStepBody) {
    const rank = await this.access.require(s.userId, 'operator');
    const r = await this.library.step(k, no, b.step, s.userId, rank, b.note ?? null);
    await this.staff.record(s.userId, `library-${b.step}`, { key: k, version: no, note: b.note ?? null });
    return r;
  }

  /* AUD-LIB-004: an urgent recall, by an owner, with its reason; the companies that adopted the version are told at once */
  @Post(':key/versions/:no/recall') @Authenticated() @HttpCode(200)
  async recall(@CurrentSession() s: RequestSession, @Param('key', key) k: string, @Param('no', versionNo) no: number, @Body(new ZodPipe(z.strictObject({ reason: z.string().trim().min(10).max(1000) }))) b: { reason: string }) {
    const rank = await this.access.require(s.userId, 'owner');
    const r = await this.library.recall(k, no, s.userId, rank, b.reason);
    const told = await this.companies.notifyRecall(k, no, b.reason);
    await this.staff.record(s.userId, 'library-recall', { key: k, version: no, reason: b.reason, companies: told.companies, people: told.people });
    return { ...r, ...told };
  }

  @Post(':key/reviews') @Authenticated() @HttpCode(201)
  async review(@CurrentSession() s: RequestSession, @Param('key', key) k: string, @Body(new ZodPipe(librarySpecialistReviewBody)) b: LibrarySpecialistReviewBody) {
    await this.access.require(s.userId, 'operator');
    const r = await this.library.recordReview(k, b, s.userId);
    await this.staff.record(s.userId, 'library-specialist-review', { key: k, version: b.versionNo, verdict: b.verdict, jurisdiction: b.jurisdiction, reviewer: b.reviewerName });
    return r;
  }
}
