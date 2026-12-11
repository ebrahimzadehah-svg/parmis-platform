/* Notifications of the signed-in user in the active company. The stream is Server-Sent Events (SSE works unbuffered on
   this host, PROJECT_STATUS): the unread count, then a heartbeat; the client reconnects after 5 minutes. At most
   MAX_STREAMS open per process (TECH_STACK 7: the account counts threads and connections). */
import { Body, Controller, Get, HttpCode, Inject, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { RequestContext } from '@pax/shared';
import { z } from 'zod';
import { Authenticated } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { NotificationService } from '../application/notification.service';

const MAX_STREAMS = 20;
let open = 0;
const prefsBody = z.strictObject({ emailEnabled: z.boolean() });
const markBody = z.strictObject({ ids: z.union([z.literal('all'), z.array(z.string().regex(/^[0-9a-f-]{36}$/i)).max(200)]) });

const activeUser = (ctx: RequestContext) => {
  if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
  return ctx.actor.kind === 'user' ? ctx.actor.userId : '';
};

@Controller('v1/notification')
export class NotificationController {
  constructor(@Inject(NotificationService) private readonly notifications: NotificationService) {}

  @Get('items') @Authenticated({ self: true })
  async items(@Ctx() ctx: RequestContext, @Query('unread') unread?: string) {
    const userId = activeUser(ctx);
    return { items: await this.notifications.list(ctx, userId, unread === '1'), unread: await this.notifications.unreadCount(ctx, userId) };
  }

  @Post('items/read') @Authenticated({ self: true }) @HttpCode(200)
  async read(@Ctx() ctx: RequestContext, @Body(new ZodPipe(markBody)) b: z.infer<typeof markBody>) {
    return { updated: await this.notifications.markRead(ctx, activeUser(ctx), b.ids) };
  }

  @Get('preferences') @Authenticated({ self: true })
  async preferences(@Ctx() ctx: RequestContext) { return this.notifications.preferences(ctx, activeUser(ctx)); }

  @Put('preferences') @Authenticated({ self: true }) @HttpCode(204)
  async setPreferences(@Ctx() ctx: RequestContext, @Body(new ZodPipe(prefsBody)) b: z.infer<typeof prefsBody>) {
    await this.notifications.setPreferences(ctx, activeUser(ctx), b.emailEnabled);
  }

  @Get('stream') @Authenticated({ self: true })
  async stream(@Ctx() ctx: RequestContext, @Req() req: { raw: { on(e: string, f: () => void): void } }, @Res() reply: { hijack(): void; raw: NodeJS.WritableStream & { writeHead(s: number, h: Record<string, string>): void; end(): void } }) {
    const userId = activeUser(ctx);
    if (open >= MAX_STREAMS) throw new ProblemException(503, 'busy', 'Too many open streams; poll instead', { 'retry-after': '30' });
    open++;
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
    let last = -1; let closed = false;
    const push = async () => {
      if (closed) return;
      try {
        const n = await this.notifications.unreadCount(ctx, userId);
        raw.write(n !== last ? `event: unread\ndata: ${JSON.stringify({ unread: n })}\n\n` : ': heartbeat\n\n');
        last = n;
      } catch { stop(); }
    };
    const timer = setInterval(push, 15_000);
    const limit = setTimeout(() => stop(), 5 * 60_000);
    function stop() { if (closed) return; closed = true; clearInterval(timer); clearTimeout(limit); open--; try { raw.end(); } catch { /* closed */ } }
    req.raw.on('close', stop);
    raw.write('retry: 5000\n\n');
    await push();
  }
}
