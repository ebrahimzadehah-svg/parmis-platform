/* Uploading a file to the documents service (API_STRATEGY 3-7): the raw bytes, the name in X-File-Name, the CSRF token;
   progress through XMLHttpRequest. The answer is the file's id, to put in a form field; the module attaches it. */
import { API_BASE, ApiError, csrfToken } from './api';

export interface FileMeta { id: string; name: string; mime: string; kind: string; size: number; warning?: string | null }

export function uploadFile(file: File, onProgress?: (fraction: number) => void): Promise<FileMeta> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${API_BASE}/documents/uploads`);
    x.withCredentials = true;
    x.setRequestHeader('content-type', 'application/octet-stream');
    x.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    x.setRequestHeader('accept', 'application/json, application/problem+json');
    const t = csrfToken(); if (t) x.setRequestHeader('x-csrf-token', t);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onerror = () => reject(new ApiError(0, 'network', 'network'));
    x.onload = () => {
      let data: Record<string, unknown> = {};
      try { data = JSON.parse(x.responseText || '{}'); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) return resolve(data as unknown as FileMeta);
      reject(new ApiError(x.status, String(data.type ?? '').split('/').pop() || `http-${x.status}`, String(data.title ?? x.statusText)));
    };
    x.send(file);
  });
}

export const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.heic,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.dwg,.dxf,.zip,.csv,.txt';

export function sizeText(n: number, lang: string): string {
  const f = (v: number, d = 1) => new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: d }).format(v);
  return n >= 1048576 ? `${f(n / 1048576)} MB` : n >= 1024 ? `${f(n / 1024, 0)} KB` : `${f(n, 0)} B`;
}
