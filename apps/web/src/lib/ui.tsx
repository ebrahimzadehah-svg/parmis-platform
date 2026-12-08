/* App-level building blocks on @pax/ui: form fields, problem messages, toasts, confirmation and the step-up dialog
   (SECURITY_ARCHITECTURE 3-4: sensitive actions need a password confirmed within 10 minutes). */
import { createContext, useCallback, useContext, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Info } from 'lucide-react';
import { Button, Dialog, DialogContent, Input, cn } from '@pax/ui';
import { api, ApiError } from './api';
import type { Dict } from '@/i18n/en';
import { fill, useT } from './i18n';
import { useSession } from './session';

export function errorText(t: Dict, e: unknown): string {
  if (!(e instanceof ApiError)) return t.errors.generic;
  /* the user closed the password confirmation: nothing to report */
  if (e.code === 'reauthentication-cancelled') return '';
  if (e.code === 'network') return t.errors.network;
  if (e.code === 'no-answer') return t.errors['no-answer'];
  if (e.code === 'throttled') return e.retryAfterS ? fill(t.errors.throttled, { s: e.retryAfterS }) : t.errors.throttledNoTime;
  if (e.code === 'password-policy') {
    const issues = e.errors.map((i) => (t.policy as Record<string, string>)[i.message]).filter(Boolean);
    return [t.errors['password-policy'], ...issues].join(' ');
  }
  if (e.code === 'not-found' || e.status === 404) return t.errors['not-found'];
  /* PC-8: a change inside a closed reporting period */
  if (e.code === 'period-closed') return fill(t.period.locked, { d: e.errors[0]?.message ?? '' });
  if (e.code === 'after-data-date') return t.period.afterDataDate;
  return (t.errors as Record<string, string>)[e.code] ?? t.errors.generic;
}

export function Field({ label, hint, error, children, optional, labelEnd }: { label: string; hint?: ReactNode; error?: string; children: (id: string) => ReactNode; optional?: boolean; labelEnd?: ReactNode }) {
  const id = useId();
  const { t } = useT();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-fg">{label}{optional && <span className="ms-1 text-xs font-normal text-fg-2">({t.common.optional})</span>}</label>
        {labelEnd}
      </div>
      {children(id)}
      {hint && !error && <p className="text-xs text-fg-2">{hint}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}

const LARGE_INPUT = 'h-11 w-full rounded-lg border border-line-input bg-surface px-3.5 text-[15px] text-fg outline-none transition-colors placeholder:text-fg-3 ' +
  'focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus/30';

/* Text field. `large`: the 44-px fields of the sign-in screens. A password field can show its text (eye button); the
   value never leaves the field, the button only switches the input type. */
export function TextField({ label, value, onChange, type = 'text', autoComplete, hint, error, optional, required, inputMode, dir, autoFocus, maxLength, placeholder, large, labelEnd, list, disabled }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; autoComplete?: string; hint?: ReactNode; error?: string; optional?: boolean; required?: boolean;
  inputMode?: 'numeric' | 'email' | 'text'; dir?: 'ltr' | 'rtl' | 'auto'; autoFocus?: boolean; maxLength?: number; placeholder?: string; large?: boolean; labelEnd?: ReactNode; list?: string; disabled?: boolean;
}) {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  const password = type === 'password';
  const common = {
    value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value), type: password && shown ? 'text' : type, autoComplete, required, inputMode,
    dir, autoFocus, maxLength, placeholder, list, disabled, 'aria-invalid': error ? true : undefined,
  } as const;
  return (
    <Field label={label} hint={hint} error={error} optional={optional} labelEnd={labelEnd}>
      {(id) => (password ? (
        <div className="relative">
          {large ? <input id={id} {...common} className={cn(LARGE_INPUT, 'pe-11')} /> : <Input id={id} {...common} className="pe-9" />}
          <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? t.auth.hidePassword : t.auth.showPassword} aria-pressed={shown}
            className={cn('absolute inset-y-0 end-0 flex items-center justify-center rounded-e-lg text-fg-2 outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-focus', large ? 'w-11' : 'w-9')}>
            {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      ) : large ? <input id={id} {...common} className={LARGE_INPUT} /> : <Input id={id} {...common} />)}
    </Field>
  );
}

export function Alert({ tone = 'danger', children }: { tone?: 'danger' | 'success' | 'info' | 'warning'; children: ReactNode }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm',
      tone === 'danger' ? 'border-line bg-danger-soft text-fg' : tone === 'success' ? 'border-line bg-success-soft text-fg' : tone === 'warning' ? 'border-warning/40 bg-warning-soft text-fg' : 'border-line bg-surface-2 text-fg')}>
      {tone === 'danger' ? <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" /> : tone === 'warning' ? <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" /> : tone === 'info' ? <Info className="mt-0.5 size-4 shrink-0 text-fg-2" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- toasts */
const ToastCtx = createContext<(msg: string, tone?: 'success' | 'danger') => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; tone: 'success' | 'danger' }[]>([]);
  const seq = useRef(0);
  const push = useCallback((msg: string, tone: 'success' | 'danger' = 'success') => {
    const id = ++seq.current;
    setItems((x) => [...x.slice(-2), { id, msg, tone }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4">
        {items.map((i) => (
          <div key={i.id} className="pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm shadow-float">
            {i.tone === 'success' ? <CheckCircle2 className="size-4 text-success" /> : <AlertCircle className="size-4 text-danger" />}{i.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------------------------------------------------------------- confirmation */
export function ConfirmDialog({ open, onOpenChange, title, body, confirmLabel, danger, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; body?: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<void> | void;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { setError(null); onOpenChange(o); } }}>
      <DialogContent title={title} closeLabel={t.common.close}>
        <div className="flex flex-col gap-3 p-4">
          {body && <div className="text-sm text-fg-2">{body}</div>}
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>{t.common.cancel}</Button>
            <Button variant={danger ? 'danger' : 'primary'} disabled={busy} onClick={async () => {
              setBusy(true); setError(null);
              try { await onConfirm(); onOpenChange(false); } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
            }}>{busy ? t.common.saving : confirmLabel}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- step-up */
type Guard = <T>(fn: () => Promise<T>) => Promise<T>;
const StepUpCtx = createContext<Guard>((fn) => fn());

export function StepUpProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const { state } = useSession();
  const mfa = (state.kind === 'ready' || state.kind === 'choose-company') && state.user.mfaEnabled;
  const [pending, setPending] = useState<{ resolve: () => void; reject: (e: unknown) => void } | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const guard = useCallback<Guard>(async (fn) => {
    try { return await fn(); }
    catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'reauthentication-required') throw e;
      await new Promise<void>((resolve, reject) => { setPassword(''); setCode(''); setError(null); setPending({ resolve, reject }); });
      return fn();
    }
  }, []);

  const close = () => { pending?.reject(new ApiError(401, 'reauthentication-cancelled', 'cancelled')); setPending(null); };
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await api('POST', '/identity/sessions/current/reauthenticate', { body: { password, ...(mfa && code ? { code } : {}) }, quiet: true });
      const p = pending; setPending(null); setPassword(''); setCode(''); p?.resolve();
    } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
  };

  return (
    <StepUpCtx.Provider value={guard}>
      {children}
      <Dialog open={pending !== null} onOpenChange={(o) => { if (!o && !busy) close(); }}>
        <DialogContent title={t.stepUp.title} description={t.stepUp.sub} closeLabel={t.common.close}>
          <form className="flex flex-col gap-3 p-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <TextField label={t.auth.password} type="password" autoComplete="current-password" value={password} onChange={setPassword} required autoFocus />
            {mfa && <TextField label={t.auth.codeLabel} value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" />}
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close} disabled={busy}>{t.common.cancel}</Button>
              <Button variant="primary" type="submit" disabled={busy || !password}>{busy ? t.common.saving : t.stepUp.confirm}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </StepUpCtx.Provider>
  );
}
export const useStepUp = () => useContext(StepUpCtx);

/* ---------------------------------------------------------------- form dialog */
/* a refusal the page has already put in the reader's words (DEF-066): the dialog stays open and adds no generic line */
export function shownError(e: unknown): Error & { shown: true } { return Object.assign(e instanceof Error ? e : new Error(String(e)), { shown: true as const }); }
const isShown = (e: unknown) => typeof e === 'object' && e !== null && (e as { shown?: unknown }).shown === true;
export function FormDialog({ open, onOpenChange, title, description, submitLabel, canSubmit = true, onSubmit, children, wide }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; submitLabel: string; canSubmit?: boolean;
  onSubmit: () => Promise<void>; children: ReactNode; wide?: boolean;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { setError(null); onOpenChange(o); } }}>
      <DialogContent title={title} description={description} closeLabel={t.common.close} className={wide ? 'w-[min(680px,calc(100vw-32px))]' : undefined}>
        <form className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto p-4" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError(null);
          try { await onSubmit(); onOpenChange(false); } catch (err) { setError(isShown(err) ? null : errorText(t, err)); } finally { setBusy(false); }
        }}>
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">{children}</fieldset>
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>{t.common.cancel}</Button>
            <Button variant="primary" type="submit" disabled={busy || !canSubmit}>{busy ? t.common.saving : submitLabel}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SelectField({ label, value, onChange, options, optional }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; optional?: boolean }) {
  return (
    <Field label={label} optional={optional}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}
          className="h-ctl w-full rounded-lg border border-line-input bg-surface px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus">
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}
