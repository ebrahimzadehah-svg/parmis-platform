/* Session state of the web app (IDENTITY_MODEL 3, TENANCY_MODEL 4):
     loading -> anonymous | mfa (second factor pending) | choose-company (signed in, no active company) | ready
   The server is the authority: the state is always re-read from /identity/sessions/current and /company-core/me/access;
   permissions here only show or hide controls (PERMISSION_MODEL 3), the API checks every call. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, onApiError, setCsrf } from './api';
import type { Access, Company, CurrentSession, User } from './types';

export type SessionState =
  | { kind: 'loading' }
  | { kind: 'anonymous'; expired?: boolean }
  | { kind: 'mfa'; user: User }
  | { kind: 'choose-company'; user: User; aal: number; companies: Company[]; error?: string }
  | { kind: 'ready'; user: User; aal: number; companies: Company[]; company: Company; access: Access };

interface SessionApi {
  state: SessionState;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  completeMfa: (body: { code: string } | { recoveryCode: string }) => Promise<void>;
  switchCompany: (tenantId: string) => Promise<void>;
  signOut: () => Promise<void>;
  can: (permission: string) => boolean;
}

const Ctx = createContext<SessionApi | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ kind: 'loading' });
  const busy = useRef<Promise<void> | null>(null);

  const load = useCallback(async (): Promise<void> => {
    let me: CurrentSession;
    try { me = await api<CurrentSession>('GET', '/identity/sessions/current', { quiet: true }); }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setCsrf(null);
        /* the server ended a session that was in use (timeout, revocation): say so on the sign-in screen */
        setState((prev) => ({ kind: 'anonymous', expired: prev.kind === 'ready' || prev.kind === 'choose-company' || prev.kind === 'mfa' }));
        return;
      }
      throw e;
    }
    if (me.mfaPending) { setState({ kind: 'mfa', user: me.user }); return; }
    const { items: companies } = await api<{ items: Company[]; current: string | null }>('GET', '/identity/companies', { quiet: true });
    if (me.tenantId) {
      try {
        const access = await api<Access>('GET', '/company-core/me/access', { quiet: true });
        const company = companies.find((c) => c.tenantId === me.tenantId) ?? { tenantId: me.tenantId, name: '' };
        setState({ kind: 'ready', user: me.user, aal: me.aal, companies, company, access });
        return;
      } catch (e) {
        if (!(e instanceof ApiError) || e.status >= 500 || e.status === 0) throw e;
        /* membership ended or company suspended: choose again */
      }
    }
    /* One company: enter it directly (the switch still checks membership and the MFA requirement) */
    if (companies.length === 1 && !me.tenantId) {
      try {
        await api('POST', '/identity/sessions/current/company', { body: { tenantId: companies[0]!.tenantId }, quiet: true });
        return load();
      } catch (e) {
        setState({ kind: 'choose-company', user: me.user, aal: me.aal, companies, error: e instanceof ApiError ? e.code : 'generic' });
        return;
      }
    }
    setState({ kind: 'choose-company', user: me.user, aal: me.aal, companies });
  }, []);

  const refresh = useCallback(() => {
    if (!busy.current) busy.current = load().finally(() => { busy.current = null; });
    return busy.current;
  }, [load]);

  useEffect(() => { refresh().catch(() => setState({ kind: 'anonymous' })); }, [refresh]);

  /* The server ended the session or the membership: re-read the state (sign-in or company choice) */
  useEffect(() => onApiError((e) => {
    if (e.status === 401 && (e.code === 'unauthenticated' || e.code === 'membership-inactive' || e.code === 'mfa-required')) void refresh();
    if (e.code === 'company-required' || e.code === 'tenant-suspended') void refresh();
  }), [refresh]);

  const signIn = useCallback(async (email: string, password: string) => {
    await api('POST', '/identity/sessions', { body: { email, password }, quiet: true });
    await refresh();
  }, [refresh]);

  const completeMfa = useCallback(async (body: { code: string } | { recoveryCode: string }) => {
    await api('POST', '/identity/sessions/current/mfa', { body, quiet: true });
    await refresh();
  }, [refresh]);

  const switchCompany = useCallback(async (tenantId: string) => {
    await api('POST', '/identity/sessions/current/company', { body: { tenantId }, quiet: true });
    await refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    try { await api('DELETE', '/identity/sessions/current', { quiet: true }); } catch { /* already gone */ }
    setCsrf(null);
    setState({ kind: 'anonymous' });
  }, []);

  const can = useCallback((p: string) => state.kind === 'ready' && state.access.permissions.includes(p), [state]);

  const value = useMemo(() => ({ state, refresh, signIn, completeMfa, switchCompany, signOut, can }), [state, refresh, signIn, completeMfa, switchCompany, signOut, can]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/* Only inside the shell (state ready) */
export function useReady() {
  const s = useSession();
  if (s.state.kind !== 'ready') throw new Error('useReady outside a company');
  return { ...s, ready: s.state };
}
