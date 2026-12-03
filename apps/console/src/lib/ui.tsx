/* Console building blocks on @pax/ui (same as the web app, apps/web/src/lib/ui.tsx, without the customer step-up):
   form fields, problem messages, toasts, confirmation, form dialogs, names in the reader's language. */
import { createContext, useCallback, useContext, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Info } from 'lucide-react';
import { Button, Dialog, DialogContent, Input, cn } from '@pax/ui';
import { ApiError } from './api';
import type { Dict } from '@/i18n/en';
import { fill, useT } from './i18n';
import type { I18nText } from './types';

/* Keys in server error details (module and feature keys) shown by name once the catalogue is known */
let detailName: (key: string) => string = (k) => k;
export function setDetailNames(fn: (key: string) => string): void { detailName = fn; }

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
  /* catalogue rules: the server says exactly what is wrong (unknown module, not released, ...) */
  if (['invalid-content', 'not-released', 'no-code', 'invalid-state', 'invalid'].includes(e.code)) {
    const detail = e.errors.map((i) => i.message).filter(Boolean).map((m) => m.replace(/[a-z][a-z0-9-]*(:[a-z][a-z0-9-]*)?/g, (k) => detailName(k))).join('، ') || e.message;
    return `${(t.errors as Record<string, string>)[e.code] ?? t.errors.generic} (${detail})`;
  }
  if (e.code === 'not-found' || e.status === 404) return t.errors['not-found'];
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

/* A name stored per language ({fa, en, fr}): the reader's language, then English, then any, then the key */
export function nameIn(n: I18nText | null | undefined, lang: string, fallback: string): string {
  if (!n) return fallback;
  return (n as Record<string, string | undefined>)[lang] || n.en || Object.values(n).find(Boolean) || fallback;
}

export function TextArea({ label, value, onChange, hint, optional, rows = 3, maxLength }: { label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; optional?: boolean; rows?: number; maxLength?: number }) {
  return (
    <Field label={label} hint={hint} optional={optional}>
      {(id) => <textarea id={id} value={value} rows={rows} maxLength={maxLength} onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-line-input bg-surface px-2.5 py-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus" />}
    </Field>
  );
}

const LARGE_INPUT = 'h-11 w-full rounded-lg border border-line-input bg-surface px-3.5 text-[15px] text-fg outline-none transition-colors placeholder:text-fg-3 ' +
  'focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus/30';

/* Text field. `large`: the 44-px fields of the sign-in screens. A password field can show its text (eye button); the
   value never leaves the field, the button only switches the input type. */
export function TextField({ label, value, onChange, type = 'text', autoComplete, hint, error, optional, required, inputMode, dir, autoFocus, maxLength, placeholder, large, labelEnd }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; autoComplete?: string; hint?: ReactNode; error?: string; optional?: boolean; required?: boolean;
  inputMode?: 'numeric' | 'email' | 'text'; dir?: 'ltr' | 'rtl' | 'auto'; autoFocus?: boolean; maxLength?: number; placeholder?: string; large?: boolean; labelEnd?: ReactNode;
}) {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  const password = type === 'password';
  const common = {
    value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value), type: password && shown ? 'text' : type, autoComplete, required, inputMode,
    dir, autoFocus, maxLength, placeholder, 'aria-invalid': error ? true : undefined,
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

export function Alert({ tone = 'danger', children }: { tone?: 'danger' | 'success' | 'info'; children: ReactNode }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-md border px-3 py-2 text-sm',
      tone === 'danger' ? 'border-line bg-danger-soft text-fg' : tone === 'success' ? 'border-line bg-success-soft text-fg' : 'border-line bg-surface-2 text-fg')}>
      {tone === 'danger' ? <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" /> : tone === 'info' ? <Info className="mt-0.5 size-4 shrink-0 text-fg-2" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />}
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
          <div key={i.id} className="pointer-events-auto flex max-w-md items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-float">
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

/* ---------------------------------------------------------------- form dialog */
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
          try { await onSubmit(); onOpenChange(false); } catch (err) { setError(errorText(t, err)); } finally { setBusy(false); }
        }}>
          <fieldset disabled={busy} className="flex flex-col gap-4">{children}</fieldset>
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
          className="h-ctl w-full rounded-md border border-line-input bg-surface px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus">
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}
