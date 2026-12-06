/* A drawing sheet (an image, or a page of a PDF) drawn to a canvas, shared by the comparison of two revisions (E-2c) and
   the markup on the sheet (E-2i). */
/* A sheet drawn to a canvas of the given width, with no object URL (the page's security policy allows images only
   from itself and data: URLs, and no frames of blob: URLs): an image through a data: URL, a PDF page through pdf.js
   (loaded only here; its worker is served by the app itself). */
export type Source = { url: string; pdf: boolean };
async function bytesOf(url: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { credentials: 'include', signal });
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}
async function imageSheet(blob: Blob, width: number): Promise<{ canvas: HTMLCanvasElement; pages: number }> {
  const dataUrl = await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('read')); r.readAsDataURL(blob); });
  const im = await new Promise<HTMLImageElement>((ok, ko) => { const x = new Image(); x.onload = () => ok(x); x.onerror = () => ko(new Error('image')); x.src = dataUrl; });
  const scale = Math.min(1, width / im.naturalWidth);
  const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * scale); c.height = Math.round(im.naturalHeight * scale);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  return { canvas: c, pages: 1 };
}
async function pdfSheet(blob: Blob, page: number, width: number): Promise<{ canvas: HTMLCanvasElement; pages: number }> {
  const pdfjs = await import('pdfjs-dist');
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  /* pdf.js 6 has no eval at all: nothing to switch off for the page's policy */
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const p = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
    const vp = p.getViewport({ scale: width / p.getViewport({ scale: 1 }).width });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await p.render({ canvas: c, canvasContext: g, viewport: vp }).promise;
    return { canvas: c, pages: doc.numPages };
  } finally { void task.destroy(); }
}
export async function sheetOf(s: Source, page: number, width: number, signal: AbortSignal) {
  const blob = await bytesOf(s.url, signal);
  return s.pdf ? pdfSheet(blob, page, width) : imageSheet(blob, width);
}
