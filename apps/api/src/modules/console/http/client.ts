import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { StaffClient } from '../../platform/public-api';

export interface Reply { header(name: string, value: string): unknown }
export const Client = createParamDecorator((_d: unknown, context: ExecutionContext): StaffClient => {
  const req = context.switchToHttp().getRequest<{ ip?: string; headers: Record<string, string | undefined> }>();
  return { ip: req.ip, userAgent: req.headers['user-agent'] };
});
