/* Small data layer: load on mount, reload on demand, and reload everywhere a tag is invalidated after a change.
   No global cache: lists are small in Phase 3 and always fresh (permissions can change between two clicks). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

const bus = new EventTarget();
export function invalidate(...tags: string[]): void { for (const t of tags) bus.dispatchEvent(new Event(t)); }

export interface Resource<T> { data: T | undefined; error: ApiError | null; loading: boolean; reload: () => void }

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>, deps: readonly unknown[], tags: readonly string[] = []): Resource<T> {
  const [state, setState] = useState<{ data: T | undefined; error: ApiError | null; loading: boolean }>({ data: undefined, error: null, loading: true });
  const [n, setN] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const reload = useCallback(() => setN((x) => x + 1), []);
  useEffect(() => {
    const ctl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    loadRef.current(ctl.signal).then(
      (data) => { if (!ctl.signal.aborted) setState({ data, error: null, loading: false }); },
      (e: unknown) => {
        if (ctl.signal.aborted) return;
        setState((s) => ({ data: s.data, loading: false, error: e instanceof ApiError ? e : new ApiError(0, 'generic', String(e)) }));
      },
    );
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  useEffect(() => {
    if (!tags.length) return;
    const on = () => reload();
    for (const t of tags) bus.addEventListener(t, on);
    return () => { for (const t of tags) bus.removeEventListener(t, on); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tags.join('|'), reload]);
  return { ...state, reload };
}
