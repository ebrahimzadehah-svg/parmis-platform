/* The server's PDF engine (COR-1, ADR-091). Letters are typeset by Typst (0.14, WebAssembly build of typst.ts, Apache
   2.0) into vector PDFs with real, shaped Persian text; PDFs are joined by pdf-lib (MIT) page by page, so vector pages
   stay vector. The typesetter is loaded on first use only (about 200 MB of memory) and kept: one compiler, used
   synchronously, its files mapped for one compilation and unmapped after, so two letters never see each other's files.
   It reads no disk or network of its own: fonts are added at start, every image is handed in as bytes. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { imagesTypst } from '@pax/domain';
import { ProblemException } from './problem';

const FONT_FILES = ['Vazirmatn-Regular.ttf', 'Vazirmatn-Bold.ttf', 'NotoNaskhArabic_400Regular.ttf', 'NotoNaskhArabic_700Bold.ttf'];
const WASM = 'typst_ts_web_compiler_bg.wasm';

/* the bundle keeps its assets in dist/assets; tests and the dev server run from the sources */
function asset(...p: string[]): string {
  const here = typeof __dirname === 'string' ? __dirname : process.cwd();
  const cands = [join(here, 'assets', ...p), join(here, '..', 'assets', ...p), join(here, '..', '..', 'assets', ...p), join(process.cwd(), 'assets', ...p), join(process.cwd(), 'apps', 'api', 'assets', ...p)];
  const hit = cands.find((c) => existsSync(c));
  if (!hit) throw new Error(`asset ${p.join('/')} not found`);
  return hit;
}
function wasmPath(): string {
  try { return asset('typst', WASM); } catch { /* from node_modules when running the sources */ }
  const cands = [join(process.cwd(), 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg', WASM), join(process.cwd(), '../../node_modules/@myriaddreamin/typst-ts-web-compiler/pkg', WASM)];
  const hit = cands.find((c) => existsSync(c));
  if (!hit) throw new Error('typst wasm not found');
  return hit;
}

interface Compiler { map_shadow(path: string, content: Uint8Array): boolean; unmap_shadow(path: string): boolean; add_source(path: string, content: string): boolean; compile(main: string, inputs: null, fmt: string, diag: number): Uint8Array }
let compiler: Promise<Compiler> | null = null;
async function load(): Promise<Compiler> {
  const mod = await import('@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler.mjs') as unknown as { default: (o: { module_or_path: Uint8Array }) => Promise<unknown>; TypstCompilerBuilder: new () => { set_dummy_access_model(): void; add_raw_font(b: Uint8Array): Promise<void>; build(): Promise<Compiler> } };
  await mod.default({ module_or_path: new Uint8Array(readFileSync(wasmPath())) });
  const b = new mod.TypstCompilerBuilder();
  b.set_dummy_access_model();
  for (const f of FONT_FILES) await b.add_raw_font(new Uint8Array(readFileSync(asset('fonts', f))));
  return b.build();
}

export type PdfFiles = Record<string, Uint8Array>;

/* a Typst source and its files (paths as the source names them) → PDF bytes */
export async function typesetPdf(source: string, files: PdfFiles = {}): Promise<Uint8Array> {
  compiler ??= load().catch((e) => { compiler = null; throw e; });
  const c = await compiler;
  const paths = Object.keys(files);
  try {
    for (const p of paths) c.map_shadow(p, files[p]!);
    c.add_source('/main.typ', source);
    const out = c.compile('/main.typ', null, 'pdf', 0);
    return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayLike<number>);
  } catch (e) {
    throw new ProblemException(422, 'pdf-failed', 'The PDF could not be made from this content', {}, [{ path: 'pdf', message: String(e).slice(0, 500) }]);
  } finally {
    for (const p of paths) { try { c.unmap_shadow(p); } catch { /* already gone */ } }
  }
}

const IMG_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
export const pictureToPdfMimes = Object.keys(IMG_EXT);
/* pictures (scanned pages) → one PDF, each on its own A4 page at its own resolution */
export async function picturesToPdf(pics: { mime: string; bytes: Uint8Array }[], title: string): Promise<Uint8Array> {
  const files: PdfFiles = {}; const paths: string[] = [];
  pics.forEach((p, i) => {
    const ext = IMG_EXT[p.mime];
    if (!ext) throw new ProblemException(415, 'file-type-not-allowed', 'Only PNG, JPEG, GIF or WebP pictures become a PDF (a HEIC photo: take it again as JPEG)');
    const path = `/scan/${i + 1}.${ext}`; files[path] = p.bytes; paths.push(path);
  });
  return typesetPdf(imagesTypst(paths, title), files);
}

/* the pages of a PDF (null when it cannot be read, e.g. encrypted) */
export async function pdfPages(bytes: Uint8Array): Promise<number | null> {
  try { return (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount(); } catch { return null; }
}
/* PDFs one after another; a part that cannot be read is skipped and named in the result */
export async function joinPdfs(parts: { name: string; bytes: Uint8Array }[], title: string): Promise<{ bytes: Uint8Array; skipped: string[] }> {
  const out = await PDFDocument.create();
  out.setTitle(title.slice(0, 300)); out.setProducer('PAX'); out.setCreator('PAX');
  const skipped: string[] = [];
  for (const p of parts) {
    try {
      const src = await PDFDocument.load(p.bytes, { updateMetadata: false });
      for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
    } catch { skipped.push(p.name); }
  }
  return { bytes: await out.save(), skipped };
}
