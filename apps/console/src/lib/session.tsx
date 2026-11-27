/* Staff session of the console (ADR-028): loading -> anonymous | enrol (first sign-in: the second factor must be set up)
   | mfa (code pending) | ready. The server decides; the state is always re-read from /console/auth/sessions/current, and a
   401 from any call sends the person back to sign-in (idle 30 minutes, absolute 8 hours). */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, onApiError, setCsrf } from './api';
import type { CurrentSession, Role, Staff } from './types';

export type SessionState =
  | { kind: 'loading' }
  | { kind: 'anonymous'; expired?: boolean }
  | { kind: 'enrol'; staff: Staff }
  | { kind: 'mfa'; staff: Staff }
  | { kind: 'ready'; staff: Staff };

interface SessionApi {
  state: SessionState;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  verify: (code: string) => Promise<void>;
  confirmEnrolment: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<SessionApi | null>(null);
const RANK: Record<Role, number> = { viewer: 1, operator: 2, owner: 3 };

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ kind: 'loading' });

  const load = useCallback(async () => {
    try {
      const me = await api<CurrentSession>('GET', '/console/auth/sessions/current', { quiet: true });
      setState(me.mfaPending ? { kind: me.staff.mfaEnrolled ? 'mfa' : 'enrol', staff: me.staff } : { kind: 'ready', staff: me.staff });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setCsrf(null);
        setState((prev) => ({ kind: 'anonymous', expired: prev.kind === 'ready' }));
        return;
      }
      setState({ kind: 'anonymous' });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => onApiError((e) => { if (e.status === 401) void load(); }), [load]);

  const value = useMemo<SessionApi>(() => ({
    state,
    refresh: load,
    signIn: async (email, password) => { await api('POST', '/console/auth/sessions', { body: { email, password }, quiet: true }); await load(); },
    verify: async (code) => { await api('POST', '/console/auth/sessions/current/mfa', { body: { code }, quiet: true }); await load(); },
    confirmEnrolment: async (code) => { await api('POST', '/console/auth/mfa/totp/confirm', { body: { code }, quiet: true }); await load(); },
    signOut: async () => {
      try { await api('DELETE', '/console/auth/sessions/current', { quiet: true }); } catch { /* already ended */ }
      setCsrf(null); setState({ kind: 'anonymous' });
    },
  }), [state, load]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/* Inside the shell: the signed-in staff member and their role. `can` only hides controls; the API checks every call. */
export function useStaff() {
  const { state, signOut } = useSession();
  if (state.kind !== 'ready') throw new Error('useStaff before sign-in');
  return { staff: state.staff, can: (min: Role) => RANK[state.staff.role] >= RANK[min], signOut };
}
