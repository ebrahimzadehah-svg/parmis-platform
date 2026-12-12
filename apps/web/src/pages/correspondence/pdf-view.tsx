/* A PDF shown as pages (pdf.js on canvases: the page's security policy allows no frames of blob: URLs). The text of a
   letter PDF is real text; the canvases are only the preview, with a text alternative for screen readers. */
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';

export function PdfPages({ blob, label, width = 760 }: { blob: Blob | null; label: string; width?: number }) {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let dead = false; const host = box.current;
    if (!blob || !host) return;
    setErr(false);
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
        const doc = await task.promise;
        if (dead) { void task.destroy(); return; }
        host.replaceChildren();
        const w = Math.min(width, host.clientWidth || width);
        for (let i = 1; i <= doc.numPages; i++) {
          const p = await doc.getPage(i);
          const ratio = window.devicePixelRatio || 1;
          const vp = p.getViewport({ scale: (w / p.getViewport({ scale: 1 }).width) * ratio });
          const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          c.style.width = `${Math.round(vp.width / ratio)}px`; c.className = 'mx-auto mb-3 block rounded-sm bg-white shadow-md ring-1 ring-black/10';
          c.setAttribute('data-pdf-page', String(i)); c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${label} · ${i}/${doc.numPages}`);
          const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
          await p.render({ canvas: c, canvasContext: g, viewport: vp }).promise;
          if (dead) break;
          host.appendChild(c);
        }
        setPages(doc.numPages);
        void task.destroy();
      } catch { if (!dead) setErr(true); }
    })();
    return () => { dead = true; };
  }, [blob, width, label]);
  return (
    <div className="rounded-xl bg-surface-2 p-3" data-pdf-view data-pages={pages}>
      {!blob && !err && <p className="p-6 text-center text-sm text-fg-2">{t.common.loading}</p>}
      {err && <p className="p-6 text-center text-sm text-danger">{t.errors.generic}</p>}
      <div ref={box} />
    </div>
  );
}
