/* Files in forms (F-3): drop or pick files, see them upload, remove them; read-only chips with a download link and a
   small preview for pictures. The server checks the type from the content and the size; its refusal is shown on the file. */
import { useRef, useState } from 'react';
import { File as FileIcon, FileImage, FileSpreadsheet, FileText, FileArchive, PenTool, Paperclip, Upload, X } from 'lucide-react';
import { Button, cn } from '@pax/ui';
import { ApiError } from '@/lib/api';
import { ACCEPT, sizeText, uploadFile, type FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';

const ICON: Record<string, typeof FileIcon> = { pdf: FileText, image: FileImage, excel: FileSpreadsheet, word: FileText, powerpoint: FileText, drawing: PenTool, archive: FileArchive, text: FileText };
export const fileIcon = (kind: string) => ICON[kind] ?? FileIcon;

interface Busy { key: string; name: string; progress: number; error: string | null }

export function FilesInput({ value, onChange, meta, onMeta, max = 10, id, compact, locked, href }: {
  value: string[]; onChange: (ids: string[]) => void; meta: Record<string, FileMeta>; onMeta: (m: FileMeta) => void; max?: number; id?: string; compact?: boolean;
  /* files that stay (the evidence of a posted voucher): shown without a remove button */ locked?: string[]; href?: (id: string) => string | null;
}) {
  const { t, lang } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<Busy[]>([]);
  const [over, setOver] = useState(false);
  const room = max - value.length - busy.filter((b) => !b.error).length;
  const errText = (e: unknown) => {
    const code = e instanceof ApiError ? e.code : 'network';
    return (t.files.err as Record<string, string>)[code] ?? t.files.err.other;
  };
  const add = async (files: FileList | File[]) => {
    const list = [...files].slice(0, Math.max(0, room));
    let ids = value;
    for (const f of list) {
      const key = `${f.name}-${f.size}-${Math.random()}`;
      setBusy((b) => [...b, { key, name: f.name, progress: 0, error: null }]);
      try {
        const m = await uploadFile(f, (p) => setBusy((b) => b.map((x) => (x.key === key ? { ...x, progress: p } : x))));
        onMeta(m); ids = [...ids, m.id]; onChange(ids);
        setBusy((b) => b.filter((x) => x.key !== key));
      } catch (e) { setBusy((b) => b.map((x) => (x.key === key ? { ...x, error: errText(e) } : x))); }
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      {(value.length > 0 || busy.length > 0) && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((fid) => {
            const m = meta[fid]; const Icon = fileIcon(m?.kind ?? '');
            return (
              <li key={fid} className="flex max-w-full items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 text-xs">
                <Icon className="size-3.5 shrink-0 text-fg-2" />{href?.(fid) ? <a href={href(fid)!} download={m?.name} className="max-w-[220px] truncate hover:underline" dir="auto">{m?.name ?? fid.slice(0, 8)}</a> : <span className="max-w-[220px] truncate" dir="auto">{m?.name ?? fid.slice(0, 8)}</span>}
                {m && <span className="num text-fg-3">{sizeText(m.size, lang)}</span>}
                {!locked?.includes(fid) && <button type="button" className="rounded p-0.5 text-fg-3 hover:bg-surface-2 hover:text-fg" aria-label={fill(t.files.remove, { n: m?.name ?? '' })} onClick={() => onChange(value.filter((x) => x !== fid))}><X className="size-3" /></button>}
              </li>
            );
          })}
          {busy.map((b) => (
            <li key={b.key} className={cn('flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs', b.error ? 'border-danger/50 bg-danger/5 text-danger' : 'border-line bg-surface-2')}>
              <Upload className="size-3.5 shrink-0" /><span className="max-w-[180px] truncate" dir="auto">{b.name}</span>
              {b.error ? <><span>{b.error}</span><button type="button" className="p-0.5" aria-label={t.common.close} onClick={() => setBusy((x) => x.filter((y) => y.key !== b.key))}><X className="size-3" /></button></>
                : <span className="num">{Math.round(b.progress * 100)}٪</span>}
            </li>
          ))}
        </ul>
      )}
      {room > 0 && (
        <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}
          className={cn('flex items-center gap-2 rounded-md border border-dashed px-2.5 text-xs text-fg-2', compact ? 'py-1' : 'py-2', over ? 'border-accent bg-accent-soft/40' : 'border-line-strong')}>
          <Paperclip className="size-3.5 shrink-0" />
          <span className="flex-1">{compact ? t.files.dropShort : t.files.drop}</span>
          <Button id={id} type="button" size="sm" variant="secondary" onClick={() => input.current?.click()}>{t.files.pick}</Button>
          <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) void add(e.target.files); e.target.value = ''; }} />
        </div>
      )}
      {!compact && <p className="text-2xs text-fg-3">{fill(t.files.hint, { n: String(max) })}</p>}
    </div>
  );
}

/* read only: chips with a download link, a thumbnail for pictures */
export function FileChips({ ids, meta, href, print }: { ids: string[]; meta: Record<string, FileMeta>; href?: (id: string) => string | null; print?: boolean }) {
  const { lang } = useT();
  if (!ids.length) return <span className="text-sm text-fg-3">—</span>;
  return (
    <ul className="flex flex-wrap gap-2">
      {ids.map((fid) => {
        const m = meta[fid]; const Icon = fileIcon(m?.kind ?? ''); const url = href?.(fid) ?? null;
        const body = (
          <span className="flex items-center gap-2">
            {m?.kind === 'image' && url && !print && m.mime !== 'image/heic'
              ? <img src={url} alt="" loading="lazy" className="size-10 rounded object-cover" />
              : <Icon className="size-4 shrink-0 text-fg-2" />}
            <span className="flex min-w-0 flex-col"><span className="max-w-[220px] truncate text-xs" dir="auto">{m?.name ?? '—'}</span>{m && <span className="num text-2xs text-fg-3">{sizeText(m.size, lang)}</span>}</span>
          </span>
        );
        return (
          <li key={fid} className="rounded-md border border-line bg-surface px-2 py-1.5">
            {url && !print ? <a href={url} className="hover:underline" download={m?.name}>{body}</a> : body}
          </li>
        );
      })}
    </ul>
  );
}
