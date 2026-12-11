/* Route access declarations and the global Deny-by-Default guard (D-30, SECURITY_ARCHITECTURE ST-04).
   Every route carries exactly one of @Public(), @Authenticated() (a signed-in user acting on their own identity:
   profile, MFA, sessions) or @RequirePermission() (tenant data); the boot check refuses to start otherwise.
   @StepUp() additionally needs a fresh authentication (SECURITY_ARCHITECTURE 3-4: within 10 minutes). */
import { type CanActivate, type ExecutionContext, Inject, Injectable, SetMetadata, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { checkAccess, type Operation } from '@pax/shared';
import { ProblemException } from './problem';
import { contextOf, sessionOf } from './request-context';
import { CONTROLLER_ENTITLEMENTS, ENTITLEMENT_SOURCE, PERMISSION_ENGINE, type ControllerEntitlements, type EntitlementSource, type PermissionEngine } from './tokens';

const PUBLIC = 'pax:access:public';
const PERMISSION = 'pax:access:permission';
const OPERATION = 'pax:access:operation';
const AUTHENTICATED = 'pax:access:authenticated';
const STEP_UP = 'pax:access:step-up';
export const STEP_UP_WINDOW_MS = 10 * 60_000;

/* Reachable without a session. Use sparingly: health, sign-in, public website forms. */
export const Public = () => SetMetadata(PUBLIC, true);
/* A signed-in user; allowMfaPending lets the second-factor step itself through. The route's service checks the
   permission itself. Since F-9m (audit AU-P1) such a route acts on company data, so the company's subscription
   (access mode and module) applies to it as to @RequirePermission routes; self: true marks the user's own
   self-service actions (session, password, locale, notifications) that the subscription never limits. */
export const Authenticated = (opts: { allowMfaPending?: boolean; self?: boolean } = {}) => SetMetadata(AUTHENTICATED, { allowMfaPending: opts.allowMfaPending ?? false, self: opts.self ?? false });
/* Sensitive self-service action: needs a password (and second factor) entered within the last 10 minutes */
export const StepUp = () => SetMetadata(STEP_UP, true);
/* Permission name from the owning module's manifest: <module>.<resource>.<action> */
export const RequirePermission = (permission: string) => SetMetadata(PERMISSION, permission);
/* Kind of operation for the subscription check; default GET/HEAD = read, others = write. 'expand' adds users, projects, entities. */
export const Op = (op: Operation) => SetMetadata(OPERATION, op);

const DENIAL_TITLES: Record<string, string> = {
  'tenant-suspended': 'The company account is not active',
  'subscription-inactive': 'The subscription has ended; only export is available',
  'subscription-read-only': 'The subscription is read-only',
  'subscription-restricted': 'The subscription is restricted; adding users, projects or entities is not available',
  'module-not-entitled': 'This module is not part of the subscription',
};

const unauthenticated = () => new ProblemException(401, 'unauthenticated', 'Sign-in required');

export interface RouteAccess { controller: string; handler: string; public: boolean; authenticated: boolean; permission?: string }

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
      const authenticated = Reflect.getMetadata(AUTHENTICATED, fn) !== undefined || Reflect.getMetadata(AUTHENTICATED, c) !== undefined;
      out.push({ controller: c.name, handler: name, public: isPublic, authenticated, permission });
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
    const declared = [r.public, r.authenticated, Boolean(r.permission)].filter(Boolean).length;
    if (declared === 0) issues.push(`${where}: no @Public(), @Authenticated() or @RequirePermission()`);
    if (declared > 1) issues.push(`${where}: more than one of @Public(), @Authenticated(), @RequirePermission()`);
    if (r.permission && !known.has(r.permission)) issues.push(`${where}: permission ${r.permission} is not declared in any manifest`);
  }
  if (issues.length) throw new Error(`route access check failed:\n  - ${issues.join('\n  - ')}`);
}

/* Access order (PERMISSION_MODEL, SUBSCRIPTION_MODEL 3-3): public routes; then a signed-in user; then steps 1 to 3
   (tenant active, subscription allows the operation, module entitled) from the entitlement snapshot, failing closed
   when there is none; then the permission engine (3.4). */
@Injectable()
export class DenyByDefaultGuard implements CanActivate {
  /* Explicit tokens: the build has no emitDecoratorMetadata (build.mjs) */
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ENTITLEMENT_SOURCE) private readonly entitlements: EntitlementSource,
    @Inject(CONTROLLER_ENTITLEMENTS) private readonly owners: ControllerEntitlements,
    @Inject(PERMISSION_ENGINE) private readonly permissions: PermissionEngine,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    const permission = this.reflector.getAllAndOverride<string | undefined>(PERMISSION, targets);
    const auth = this.reflector.getAllAndOverride<{ allowMfaPending: boolean; self: boolean } | undefined>(AUTHENTICATED, targets);
    if (!permission && !auth) return false;
    const req = context.switchToHttp().getRequest<{ method?: string }>();
    const ctx = contextOf(req);
    const session = sessionOf(req);
    if (ctx.actor.kind !== 'user' || !session) throw unauthenticated();
    if (session.mfaPending && !auth?.allowMfaPending) throw new ProblemException(401, 'mfa-required', 'Second factor required');
    if (this.reflector.getAllAndOverride<boolean>(STEP_UP, targets) && Date.now() - session.lastAuthAt.getTime() > STEP_UP_WINDOW_MS) {
      throw new ProblemException(401, 'reauthentication-required', 'Confirm your password to continue');
    }
    if (auth?.self) return true;

    /* Tenant data needs an active company in the session (chosen with the tenant switch, never from the request) */
    if (!ctx.tenantId) throw new ProblemException(403, 'company-required', 'Choose a company first');
    const snapshot = await this.entitlements.snapshot(ctx.tenantId);
    if (!snapshot) throw new ProblemException(403, 'tenant-suspended', DENIAL_TITLES['tenant-suspended']!);
    const op = this.reflector.getAllAndOverride<Operation | undefined>(OPERATION, targets)
      ?? (req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write');
    const denial = checkAccess(snapshot, this.owners.get(context.getClass()) ?? null, op);
    if (denial) throw new ProblemException(403, denial, DENIAL_TITLES[denial]!);
    if (auth) return true;

    /* Steps 5 and 6: active membership, then the permission in at least one scope. Record scope (step 7) is checked by
       the module's service with authz.assert / applyScope and answers 404 outside the scope. */
    const result = await this.permissions.authorize(ctx, permission!);
    if (result === 'no-membership') throw new ProblemException(401, 'membership-inactive', 'Your membership in this company is not active');
    if (result !== 'allowed') throw new ProblemException(403, 'permission-denied', 'You do not have this permission');
    return true;
  }
}
