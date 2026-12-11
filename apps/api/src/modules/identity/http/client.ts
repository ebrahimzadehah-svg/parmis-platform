import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { ClientInfo } from '../application/identity.service';
import { publicOrigin } from '../../../kernel/env';

export interface Reply { header(name: string, value: string): unknown }

/* Client address (Fastify trustProxy: the proxy's X-Forwarded-For) and user agent. The origin of links in e-mails is
   the configured public origin, never the request's Host or X-Forwarded-Host: a forged host would otherwise send a
   genuine reset or invitation e-mail whose link carries the token to an attacker's site (internal audit L-01). */
export const ClientIp = createParamDecorator((_d: unknown, context: ExecutionContext): ClientInfo & { origin: string } => {
  const req = context.switchToHttp().getRequest<{ ip?: string; headers: Record<string, string | undefined> }>();
  return { ip: req.ip, userAgent: req.headers['user-agent'], origin: publicOrigin() };
});

/* Links in e-mails open the web app (apps/web, hash routes): the token travels in the fragment, so it never reaches a
   server log; the app reads it and posts it */
export const appLink = (origin: string, route: 'reset-password' | 'accept-invitation') => `${origin}/app/#/${route}?token=`;
