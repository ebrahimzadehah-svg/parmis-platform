/* Console sign-in (PHASE4_PLAN 4.1): password, then the mandatory second factor (enrolment on the first sign-in),
   one-time setup link, sign-out. Same cookie and CSRF rules as the customer application, on the console's own host. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Res } from '@nestjs/common';
import { z } from 'zod';
import { Authenticated, Public } from '../../../kernel/access';
import { HashBusyError } from '../../../kernel/auth/passwords';
import { csrfTokenFor } from '../../../kernel/crypto';
import { ProblemException } from '../../../kernel/problem';
import { CurrentSession, sessionCookie, type RequestSession } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { StaffError, StaffService, type StaffClient } from '../../platform/public-api';
import { Client, type Reply } from './client';

const email = z.string().trim().min(3).max(254).email();
const password = z.string().min(1).max(512);
const code = z.string().regex(/^\d{6}$/);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const signInBody = z.strictObject({ email, password });
const codeBody = z.strictObject({ code });
const setupBody = z.strictObject({ token, password });

const STATUS: Record<StaffError['code'], [number, string]> = {
  'invalid-credentials': [401, 'The e-mail or password is not correct'], throttled: [429, 'Too many attempts; try again later'],
  'invalid-code': [401, 'The code is not correct'], 'password-policy': [400, 'The password does not meet the policy'],
  'invalid-or-expired-token': [400, 'The link is invalid or has expired'], conflict: [409, 'Already exists'], 'not-allowed': [403, 'Not allowed'],
};
async function mapped<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); }
  catch (e) {
    if (e instanceof HashBusyError) throw new ProblemException(503, 'busy', 'Busy; try again', { 'retry-after': '2' });
    if (!(e instanceof StaffError)) throw e;
    const [status, title] = STATUS[e.code];
    throw new ProblemException(status, e.code, title, e.retryAfterS ? { 'retry-after': String(e.retryAfterS) } : {}, e.issues?.map((i) => ({ path: 'password', message: i })));
  }
}

@Controller('v1/console/auth')
export class ConsoleAuthController {
  constructor(@Inject(StaffService) private readonly staff: StaffService) {}

  @Post('sessions') @Public() @HttpCode(201)
  async signIn(@Body(new ZodPipe(signInBody)) b: z.infer<typeof signInBody>, @Client() client: StaffClient, @Res({ passthrough: true }) reply: Reply) {
    const r = await mapped(() => this.staff.signIn(b.email, b.password, client));
    reply.header('set-cookie', sessionCookie(r.token));
    return { mfaPending: true, enrolRequired: r.enrolRequired, csrfToken: csrfTokenFor(r.token) };
  }

  @Get('sessions/current') @Authenticated({ allowMfaPending: true, self: true })
  async current(@CurrentSession() s: RequestSession) {
    return { staff: await this.staff.profile(s.userId), mfaPending: s.mfaPending, csrfToken: csrfTokenFor(s.token) };
  }

  @Delete('sessions/current') @Authenticated({ allowMfaPending: true, self: true }) @HttpCode(204)
  async signOut(@CurrentSession() s: RequestSession, @Res({ passthrough: true }) reply: Reply) {
    await this.staff.signOut(s.sessionId);
    reply.header('set-cookie', sessionCookie(null));
  }

  /* First sign-in: the second factor is enrolled before anything else */
  @Post('mfa/totp') @Authenticated({ allowMfaPending: true, self: true })
  async startEnrolment(@CurrentSession() s: RequestSession) { return mapped(() => this.staff.startEnrolment(s.userId)); }

  @Post('mfa/totp/confirm') @Authenticated({ allowMfaPending: true, self: true }) @HttpCode(200)
  async confirmEnrolment(@CurrentSession() s: RequestSession, @Body(new ZodPipe(codeBody)) b: z.infer<typeof codeBody>, @Client() client: StaffClient, @Res({ passthrough: true }) reply: Reply) {
    const t = await mapped(() => this.staff.confirmEnrolment(s, b.code, client));
    reply.header('set-cookie', sessionCookie(t));
    return { csrfToken: csrfTokenFor(t) };
  }

  @Post('sessions/current/mfa') @Authenticated({ allowMfaPending: true, self: true }) @HttpCode(200)
  async secondFactor(@CurrentSession() s: RequestSession, @Body(new ZodPipe(codeBody)) b: z.infer<typeof codeBody>, @Client() client: StaffClient, @Res({ passthrough: true }) reply: Reply) {
    const t = await mapped(() => this.staff.verifySecondFactor(s, b.code, client));
    reply.header('set-cookie', sessionCookie(t));
    return { csrfToken: csrfTokenFor(t) };
  }

  /* The one-time link from the owner (or the host command): choose a password; the second factor follows at sign-in */
  @Post('setup') @Public() @HttpCode(204)
  async setup(@Body(new ZodPipe(setupBody)) b: z.infer<typeof setupBody>, @Client() client: StaffClient) {
    await mapped(() => this.staff.redeemSetup(b.token, b.password, client));
  }
}
