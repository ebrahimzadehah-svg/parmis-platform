/* Route access declarations and the global Deny-by-Default guard (D-30, SECURITY_ARCHITECTURE ST-04).
   Every route must carry exactly one of @Public() or @RequirePermission(); the boot check refuses to start
   otherwise. Until identity (3.3) and the permission engine (3.4) exist, every non-public route is refused. */
import { type CanActivate, type ExecutionContext, Inject, Injectable, SetMetadata, type Type, UnauthorizedException } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { contextOf } from './request-context';

const PUBLIC = 'pax:access:public';
const PERMISSION = 'pax:access:permission';

/* Reachable without a session. Use sparingly: health, sign-in, public website forms. */
export const Public = () => SetMetadata(PUBLIC, true);
/* Permission name from the owning module's manifest: <module>.<resource>.<action> */
export const RequirePermission = (permission: string) => SetMetadata(PERMISSION, permission);

export interface RouteAccess { controller: string; handler: string; public: boolean; permission?: string }

/* Lists every route handler of the given controllers with its declared access */
export function describeRoutes(controllers: readonly Type<unknown>[]): RouteAccess[] {
  const out: RouteAccess[] = [];
  for (const c of controllers) {
    const proto = c.prototype as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor') continue;
      const fn = proto[name];
      if (typeof fn !== 'function') continue;
      if (Reflect.getMetadata(PATH_METADATA, fn) === undefined || Reflect.getMetadata(METHOD_METADATA, fn) === undefined) continue;
      const isPublic = Reflect.getMetadata(PUBLIC, fn) === true || Reflect.getMetadata(PUBLIC, c) === true;
      const permission = (Reflect.getMetadata(PERMISSION, fn) ?? Reflect.getMetadata(PERMISSION, c)) as string | undefined;
      out.push({ controller: c.name, handler: name, public: isPublic, permission });
    }
  }
  return out;
}

/* Boot check: every route declares access, never both, and only known permissions */
export function assertRoutesDeclareAccess(controllers: readonly Type<unknown>[], knownPermissions: readonly string[]): void {
  const known = new Set(knownPermissions);
  const issues: string[] = [];
  for (const r of describeRoutes(controllers)) {
    const where = `${r.controller}.${r.handler}`;
    if (!r.public && !r.permission) issues.push(`${where}: no @Public() or @RequirePermission()`);
    if (r.public && r.permission) issues.push(`${where}: both @Public() and @RequirePermission()`);
    if (r.permission && !known.has(r.permission)) issues.push(`${where}: permission ${r.permission} is not declared in any manifest`);
  }
  if (issues.length) throw new Error(`route access check failed:\n  - ${issues.join('\n  - ')}`);
}

@Injectable()
export class DenyByDefaultGuard implements CanActivate {
  /* Explicit token: the build has no emitDecoratorMetadata (build.mjs) */
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    const permission = this.reflector.getAllAndOverride<string | undefined>(PERMISSION, targets);
    if (!permission) return false;
    const ctx = contextOf(context.switchToHttp().getRequest());
    if (ctx.actor.kind !== 'user') throw new UnauthorizedException();
    /* Permission engine arrives in 3.4 (authz.assert). Until then nothing beyond public routes is reachable. */
    return false;
  }
}
