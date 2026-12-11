/* Identity API (API_STRATEGY: /api/v1/identity/...). Thin: validation, cookies and error mapping only. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Res } from '@nestjs/common';
import {
  acceptInvitationBody, changePasswordBody, switchCompanyBody, mfaBody, reauthenticateBody, resetRedeemBody, resetRequestBody, signInBody, totpConfirmBody,
} from '@pax/shared';
import { z } from 'zod';
import { Authenticated, Public, StepUp } from '../../../kernel/access';
import { csrfTokenFor } from '../../../kernel/crypto';
import { ProblemException } from '../../../kernel/problem';
import { CurrentSession, sessionCookie, type RequestSession } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { IdentityError, IdentityService, type ClientInfo } from '../application/identity.service';
import { HashBusyError } from '../../../kernel/auth/passwords';
import { appLink, ClientIp, type Reply } from './client';

const STATUS: Record<IdentityError['code'], [number, string]> = {
  'invalid-credentials': [401, 'The e-mail or password is not correct'],
  throttled: [429, 'Too many attempts; try again later'],
  'mfa-required': [401, 'Second factor required'],
  'invalid-code': [401, 'The code is not correct'],
  'password-policy': [400, 'The password does not meet the policy'],
  'invalid-or-expired-token': [400, 'The link is invalid or has expired'],
  'not-available': [503, 'Not available yet'],
  conflict: [409, 'Already exists'],
  'mfa-enrolment-required': [403, 'This company requires two-step sign-in for your role; turn it on first'],
};

async function mapped<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); }
  catch (e) {
    if (e instanceof HashBusyError) throw new ProblemException(503, 'busy', 'Busy; try again', { 'retry-after': '2' });
    if (!(e instanceof IdentityError)) throw e;
    const [status, title] = STATUS[e.code];
    throw new ProblemException(status, e.code, title, e.retryAfterS ? { 'retry-after': String(e.retryAfterS) } : {},
      e.issues?.map((i) => ({ path: 'password', message: i })));
  }
}

const localeBody = z.strictObject({ locale: z.enum(['fa', 'en', 'fr']) });

const setSession = (reply: Reply, token: string) => reply.header('set-cookie', sessionCookie(token));

@Controller('v1/identity')
export class IdentityController {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  @Post('sessions') @Public() @HttpCode(201)
  async signIn(@Body(new ZodPipe(signInBody)) body: z.infer<typeof signInBody>, @ClientIp() client: ClientInfo, @Res({ passthrough: true }) reply: Reply) {
    const r = await mapped(() => this.identity.signIn(body.email, body.password, client));
    setSession(reply, r.token);
    return { mfaRequired: r.mfaRequired, csrfToken: csrfTokenFor(r.token) };
  }

  @Get('sessions/current') @Authenticated({ allowMfaPending: true, self: true })
  async current(@CurrentSession() s: RequestSession) {
    return {
      user: await this.identity.profile(s.userId), aal: s.aal, mfaPending: s.mfaPending, tenantId: s.tenantId,
      lastAuthAt: s.lastAuthAt.toISOString(), csrfToken: csrfTokenFor(s.token),
    };
  }

  @Delete('sessions/current') @Authenticated({ allowMfaPending: true, self: true }) @HttpCode(204)
  async signOut(@CurrentSession() s: RequestSession, @Res({ passthrough: true }) reply: Reply) {
    await this.identity.revoke(s.sessionId, 'signed-out');
    reply.header('set-cookie', sessionCookie(null));
  }

  @Post('sessions/current/mfa') @Authenticated({ allowMfaPending: true, self: true })
  async mfa(@CurrentSession() s: RequestSession, @Body(new ZodPipe(mfaBody)) body: z.infer<typeof mfaBody>, @ClientIp() client: ClientInfo, @Res({ passthrough: true }) reply: Reply) {
    const token = await mapped(() => ('code' in body
      ? this.identity.completeMfa(s, body.code, client)
      : this.identity.completeMfaWithRecoveryCode(s, body.recoveryCode, client)));
    setSession(reply, token);
    return { csrfToken: csrfTokenFor(token) };
  }

  @Post('sessions/current/reauthenticate') @Authenticated({ self: true })
  async reauthenticate(@CurrentSession() s: RequestSession, @Body(new ZodPipe(reauthenticateBody)) body: z.infer<typeof reauthenticateBody>, @ClientIp() client: ClientInfo, @Res({ passthrough: true }) reply: Reply) {
    const token = await mapped(() => this.identity.reauthenticate(s, body.password, body.code, client));
    setSession(reply, token);
    return { csrfToken: csrfTokenFor(token) };
  }

  /* The language chosen in the app, kept on the account for e-mails */
  @Put('me/locale') @Authenticated({ allowMfaPending: true, self: true }) @HttpCode(204)
  async setLocale(@CurrentSession() s: RequestSession, @Body(new ZodPipe(localeBody)) body: z.infer<typeof localeBody>) {
    await this.identity.setLocale(s.userId, body.locale);
  }

  @Get('companies') @Authenticated({ self: true })
  async companies(@CurrentSession() s: RequestSession) { return { items: await this.identity.companies(s.userId), current: s.tenantId }; }

  /* Choosing the active company: membership checked, session id rotated (CONVENTIONS 5). A company not found and one
     the user does not belong to give the same answer. */
  @Post('sessions/current/company') @Authenticated({ self: true })
  async switchCompany(@CurrentSession() s: RequestSession, @Body(new ZodPipe(switchCompanyBody)) body: z.infer<typeof switchCompanyBody>, @ClientIp() client: ClientInfo, @Res({ passthrough: true }) reply: Reply) {
    const token = await mapped(() => this.identity.switchCompany(s, body.tenantId, client));
    setSession(reply, token);
    return { tenantId: body.tenantId, csrfToken: csrfTokenFor(token) };
  }

  @Get('sessions') @Authenticated({ self: true })
  async sessions(@CurrentSession() s: RequestSession) { return { items: await this.identity.listSessions(s.userId, s.sessionId) }; }

  @Delete('sessions/:id') @Authenticated({ self: true }) @HttpCode(204)
  async revokeSession(@CurrentSession() s: RequestSession, @Param('id') id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id) || !(await this.identity.revokeOwn(s.userId, id))) throw new ProblemException(404, 'not-found', 'Not found');
  }

  @Post('mfa/totp') @Authenticated({ self: true }) @StepUp()
  async startTotp(@CurrentSession() s: RequestSession) { return this.identity.startTotp(s.userId); }

  @Post('mfa/totp/confirm') @Authenticated({ self: true })
  async confirmTotp(@CurrentSession() s: RequestSession, @Body(new ZodPipe(totpConfirmBody)) body: z.infer<typeof totpConfirmBody>, @ClientIp() client: ClientInfo, @Res({ passthrough: true }) reply: Reply) {
    const r = await mapped(() => this.identity.confirmTotp(s, body.code, client));
    setSession(reply, r.token);
    return { recoveryCodes: r.recoveryCodes, csrfToken: csrfTokenFor(r.token) };
  }

  @Put('password') @Authenticated({ self: true }) @StepUp() @HttpCode(204)
  async changePassword(@CurrentSession() s: RequestSession, @Body(new ZodPipe(changePasswordBody)) body: z.infer<typeof changePasswordBody>) {
    await mapped(() => this.identity.changePassword(s, body.newPassword));
  }

  @Post('password-resets') @Public() @HttpCode(202)
  async requestReset(@Body(new ZodPipe(resetRequestBody)) body: z.infer<typeof resetRequestBody>, @ClientIp() client: ClientInfo & { origin: string }) {
    await mapped(() => this.identity.requestPasswordReset(body.email, client, appLink(client.origin, 'reset-password')));
    return { accepted: true };
  }

  @Post('password-resets/redeem') @Public() @HttpCode(204)
  async redeemReset(@Body(new ZodPipe(resetRedeemBody)) body: z.infer<typeof resetRedeemBody>) {
    await mapped(() => this.identity.redeemPasswordReset(body.token, body.newPassword, { totp: body.code, recoveryCode: body.recoveryCode }));
  }

  @Post('invitations/accept') @Public()
  async acceptInvitation(@Body(new ZodPipe(acceptInvitationBody)) body: z.infer<typeof acceptInvitationBody>, @CurrentSession() s: RequestSession | undefined) {
    return mapped(() => this.identity.acceptInvitation(body.token, { signedInUserId: s?.userId, displayName: body.displayName, password: body.password }));
  }
}
