/* The company's logo (documents service): one picture per company, on printed forms and the profile. Fetched once per
   change; a company without a logo answers 204 and the fallback shows instead. */
import { useEffect, useState, type ReactNode } from 'react';
import { API_BASE } from './api';

let version = 0;
const listeners = new Set<() => void>();
export function bumpLogo() { version++; listeners.forEach((l) => l()); }

export function useLogoUrl(): string | null {
  const [v, setV] = useState(version);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { const l = () => setV(version); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  useEffect(() => {
    let gone = false; let made: string | null = null;
    fetch(`${API_BASE}/documents/company-logo`, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (r) => { if (r.status !== 200) return null; const b = await r.blob(); return b.size ? URL.createObjectURL(b) : null; })
      .then((u) => { made = u; if (!gone) setUrl(u); }).catch(() => undefined);
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [v]);
  return url;
}

export function CompanyLogo({ className, fallback = null }: { className?: string; fallback?: ReactNode }) {
  const url = useLogoUrl();
  return url ? <img src={url} alt="" className={className} /> : <>{fallback}</>;
}
