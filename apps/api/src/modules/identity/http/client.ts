import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { ClientInfo } from '../application/identity.service';

export interface Reply { header(name: string, value: string): unknown }

/* Client address (Fastify trustProxy: the proxy's X-Forwarded-For), user agent and the request's own origin */
export const ClientIp = createParamDecorator((_d: unknown, context: ExecutionContext): ClientInfo & { origin: string } => {
  const req = context.switchToHttp().getRequest<{ ip?: string; headers: Record<string, string | undefined>; protocol?: string }>();
  const host = req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost';
  return { ip: req.ip, userAgent: req.headers['user-agent'], origin: `${req.protocol ?? 'https'}://${host}` };
});

/* Links in e-mails open the web app (apps/web, hash routes): the token travels in the fragment, so it never reaches a
   server log; the app reads it and posts it */
export const appLink = (origin: string, route: 'reset-password' | 'accept-invitation') => `${origin}/app/#/${route}?token=`;
