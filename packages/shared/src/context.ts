/* Request context passed explicitly to every module public API (CONVENTIONS section 5,
   ARCHITECTURE_BLUEPRINT section 1). Modules never read the HTTP request directly. */

/* Where the request came from. 'ai' marks actions taken through PAX Intelligence on the
   user's behalf (ADR-019, PR-01): same principal as the user, never a system identity. */
export const CHANNELS = ['ui', 'api', 'ai', 'job', 'system'] as const;
export type Channel = (typeof CHANNELS)[number];

export type Actor =
  | { readonly kind: 'anonymous'; readonly channel: Channel }
  | {
      readonly kind: 'user';
      readonly userId: string;
      readonly channel: Channel;
      /* Present only when channel is 'ai' (PR-01) */
      readonly aiInteractionId?: string;
    }
  | { readonly kind: 'system'; readonly channel: 'job' | 'system'; readonly process: string };

export interface RequestContext {
  readonly requestId: string;
  readonly actor: Actor;
  /* Absent before sign-in and for platform-level processes */
  readonly tenantId?: string;
  readonly legalEntityId?: string;
  /* Version of the effective-access snapshot used for this request (MP-02): caches that depend on
     access are keyed with it, so revoking a role takes effect on the next request */
  readonly accessVersion?: number;
  readonly locale: 'fa' | 'en' | 'fr';
  readonly startedAt: number;
}

export function anonymousContext(requestId: string, channel: Channel = 'api', locale: RequestContext['locale'] = 'en'): RequestContext {
  return { requestId, actor: { kind: 'anonymous', channel }, locale, startedAt: Date.now() };
}

export function systemContext(requestId: string, process: string, tenantId?: string): RequestContext {
  return { requestId, actor: { kind: 'system', channel: 'job', process }, tenantId, locale: 'en', startedAt: Date.now() };
}

export function assertAiChannelConsistency(actor: Actor): void {
  if (actor.kind === 'user' && actor.aiInteractionId !== undefined && actor.channel !== 'ai') {
    throw new Error('aiInteractionId is only allowed on the ai channel');
  }
}
