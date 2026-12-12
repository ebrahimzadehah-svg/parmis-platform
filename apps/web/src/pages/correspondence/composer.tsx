/* The letter composer (COR-1, ADR-093): a word processor on an A4 page with the company's frame around it. Typing like
   Word: fonts and sizes, bold, italic, underline, colour and highlight, alignment, line spacing, indents, lists,
   tables, undo; lines and paragraphs moved with the handle or Alt+↑/↓. The signature and the stamp are placed on the
   page with the mouse, the arrows (half-millimetre steps) or numbers, the stamp in front of or behind the signature.
   What is printed is the server's PDF (Typst, ADR-093): "Preview PDF" shows it before saving. Loaded on its own. */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import { Extension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle, Color, FontSize } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { TableKit } from '@tiptap/extension-table';
import { DragHandle } from '@tiptap/extension-drag-handle-react';
import '@fontsource/noto-naskh-arabic/400.css';
import '@fontsource/noto-naskh-arabic/700.css';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Eye, GripVertical, Highlighter, IndentDecrease, IndentIncrease, Italic, List, ListOrdered, Redo2, Save, Send, Strikethrough, Table2, Underline, Undo2 } from 'lucide-react';
import { Badge, Button, Panel, cn } from '@pax/ui';
import { FONT_SIZES, LINE_HEIGHTS, cleanLayout, defaultLayout, type LetterLayout, type LNode } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { PdfPages } from './pdf-view';
import { UploadBox, usePeopleList, useUploads } from './letters';
import { fetchBytes, type Contact, type Letter, type Places, type Settings } from './model';

/* paragraph line spacing and indent, kept on the paragraph (the server reads lineHeight and indent) */
const ParagraphFormat = Extension.create({
  name: 'paragraphFormat',
  addGlobalAttributes() {
    return [{
      types: ['paragraph'],
      attributes: {
        lineHeight: { default: null, parseHTML: (el) => parseFloat(el.style.lineHeight) || null, renderHTML: (a) => (a.lineHeight ? { style: `line-height:${a.lineHeight}` } : {}) },
        indent: { default: null, parseHTML: (el) => Number(el.getAttribute('data-indent')) || null, renderHTML: (a) => (a.indent ? { 'data-indent': a.indent, style: `padding-inline-start:${a.indent * 10}mm` } : {}) },
      },
    }];
  },
  addKeyboardShortcuts() {
    return { 'Alt-ArrowUp': () => moveBlock(this.editor, -1), 'Alt-ArrowDown': () => moveBlock(this.editor, 1), Tab: () => indent(this.editor, 1), 'Shift-Tab': () => indent(this.editor, -1) };
  },
});
/* the top-level block holding the cursor swapped with its neighbour */
function moveBlock(editor: Editor, dir: -1 | 1): boolean {
  const { state } = editor; const { $from } = state.selection;
  if ($from.depth < 1) return false;
  const index = $from.index(0); const doc = state.doc;
  const other = index + dir;
  if (other < 0 || other >= doc.childCount) return true;
  const node = doc.child(index); const near = doc.child(other);
  let pos = 0; for (let i = 0; i < Math.min(index, other); i++) pos += doc.child(i).nodeSize;
  const first = dir === -1 ? node : near; const second = dir === -1 ? near : node;
  const tr = state.tr.replaceWith(pos, pos + node.nodeSize + near.nodeSize, [first, second]);
  const offset = $from.pos - $from.start(1);
  const newStart = dir === -1 ? pos + 1 : pos + near.nodeSize + 1;
  editor.view.dispatch(tr.setSelection((state.selection.constructor as unknown as { near: (p: unknown) => typeof state.selection }).near(tr.doc.resolve(Math.min(newStart + offset, tr.doc.content.size)))).scrollIntoView());
  return true;
}
function indent(editor: Editor, by: 1 | -1): boolean {
  if (editor.isActive('listItem')) return by === 1 ? editor.chain().focus().sinkListItem('listItem').run() : editor.chain().focus().liftListItem('listItem').run();
  if (editor.isActive('table')) return false;
  const cur = Number(editor.getAttributes('paragraph').indent ?? 0);
  return editor.chain().focus().updateAttributes('paragraph', { indent: Math.min(8, Math.max(0, cur + by)) || null }).run();
}

const COLORS = ['#000000', '#1f2937', '#1d4ed8', '#0f766e', '#15803d', '#b45309', '#b42318', '#7e22ce'];
const HIGHLIGHTS = ['#fff3a3', '#d1fae5', '#dbeafe', '#fde2e2'];
const FONT_CSS: Record<string, string> = { vazirmatn: "'Vazirmatn Variable', Vazirmatn, sans-serif", naskh: "'Noto Naskh Arabic', 'Vazirmatn Variable', serif" };

interface Recip { name: string; title: string; organization: string; email: string; contactId: string | null }
const blank = (): Recip => ({ name: '', title: '', organization: '', email: '', contactId: null });

export function ComposerPage({ id, replyTo }: { id: string | null; replyTo: string | null }) {
  const { t } = useT();
  const C = t.cor;
  const places = useResource((signal) => api<Places>('GET', '/correspondence/places', { signal }), [], ['correspondence']);
  const existing = useResource((signal) => (id ? api<Letter>('GET', `/correspondence/letters/${id}`, { signal }) : Promise.resolve(null)), [id], ['correspondence-edit']);
  const replied = useResource((signal) => (replyTo ? api<Letter>('GET', `/correspondence/letters/${replyTo}`, { signal }) : Promise.resolve(null)), [replyTo], ['correspondence-edit']);
  return (
    <Shell crumbs={[{ label: C.title, path: '/correspondence' }, { label: id ? C.editTitle : C.composeTitle }]}>
      <Loaded r={places}>{(p) => <Loaded r={existing}>{(l) => <Loaded r={replied}>{(rp) => <Composer places={p} letter={l} replyTo={rp} />}</Loaded>}</Loaded>}</Loaded>
    </Shell>
  );
}

function Composer({ places, letter, replyTo }: { places: Places; letter: Letter | null; replyTo: Letter | null }) {
  const { t, lang } = useT();
  const C = t.cor;
  const toast = useToast();
  const people = usePeopleList();
  const companyWide = places.entities.filter((e) => e.companyWide);
  const [projectId, setProject] = useState(letter?.projectId ?? replyTo?.projectId ?? places.projects[0]?.id ?? '');
  const [le, setLe] = useState(letter?.legalEntityId ?? replyTo?.legalEntityId ?? places.projects[0]?.legalEntityId ?? companyWide[0]?.id ?? '');
  const entity = projectId ? places.projects.find((x) => x.id === projectId)?.legalEntityId ?? le : le;
  const settings = useResource((signal) => (entity ? api<Settings>('GET', `/correspondence/settings/${entity}`, { signal }) : Promise.resolve(null)), [entity], ['correspondence']);
  const [direction, setDirection] = useState<'out' | 'internal'>((letter?.direction as 'out' | 'internal') ?? 'out');
  const [letterLang, setLetterLang] = useState<'fa' | 'en' | 'fr'>(letter?.lang ?? (lang === 'fr' ? 'fr' : 'fa'));
  const rtl = letterLang === 'fa';
  const [kind, setKind] = useState(letter?.kind ?? (replyTo ? 'reply' : 'letter'));
  const [subject, setSubject] = useState(letter?.subject ?? (replyTo?.subject ? `${C.rePrefix} ${replyTo.subject}` : ''));
  const [to, setTo] = useState<Recip[]>(letter?.to.length ? letter.to.map((p) => ({ name: p.name, title: p.title ?? '', organization: p.organization ?? '', email: p.email ?? '', contactId: p.contactId ?? null }))
    : replyTo?.from.length ? replyTo.from.map((p) => ({ ...blank(), name: p.name, organization: p.organization ?? '' })) : [blank()]);
  const [cc, setCc] = useState<Recip[]>(letter?.cc.map((p) => ({ name: p.name, title: p.title ?? '', organization: p.organization ?? '', email: p.email ?? '', contactId: p.contactId ?? null })) ?? []);
  const [links] = useState(letter?.links?.filter((k) => k.letterId).map((k) => ({ kind: k.kind, letterId: k.letterId! })) ?? (replyTo ? [{ kind: 'reply-to', letterId: replyTo.id }] : []));
  const [cls, setCls] = useState(letter?.classification ?? 'normal');
  const [urgency, setUrgency] = useState(letter?.urgency ?? 'normal');
  const [reply, setReply] = useState(letter?.replyRequired ?? false);
  const [dueOn, setDueOn] = useState(letter?.dueOn ?? '');
  const [binding, setBinding] = useState(letter?.binding ?? false);
  const [closing, setClosing] = useState(letter?.closing ?? C.closingDefault);
  const [signer, setSigner] = useState(letter?.signer?.id ?? '');
  const [reviewers, setReviewers] = useState<string[]>(letter?.steps?.filter((s) => s.role === 'review').map((s) => s.userId) ?? []);
  const [access, setAccess] = useState<string[]>(letter?.access?.map((a) => a.id) ?? []);
  const [layout, setLayout] = useState<LetterLayout>(letter?.layout ?? defaultLayout(rtl ? 'rtl' : 'ltr'));
  const layoutTouched = useRef(!!letter?.layout);
  useEffect(() => { if (!layoutTouched.current && settings.data?.layout) setLayout(cleanLayout(settings.data.layout, rtl ? 'rtl' : 'ltr')); }, [settings.data, rtl]);
  const att = useUploads('attachment');
  useEffect(() => { if (letter?.files) att.setFiles(letter.files.filter((f) => f.role === 'attachment').map((f) => ({ id: f.id, name: f.name, size: f.size }))); /* once */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [preview, setPreview] = useState<Blob | null | 'loading'>(null);
  const [dirty, setDirty] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false, code: false, codeBlock: false, blockquote: false, horizontalRule: false, link: false }),
      TextAlign.configure({ types: ['paragraph'], defaultAlignment: rtl ? 'right' : 'left' }),
      TextStyle, Color, FontSize, Highlight.configure({ multicolor: true }), TableKit.configure({ table: { resizable: true } }), ParagraphFormat,
    ],
    content: (letter?.body as object | null) ?? { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: C.greeting }] }, { type: 'paragraph' }] },
    editorProps: { attributes: { class: 'letter-body outline-none', 'aria-label': C.bodyLabel, 'data-letter-editor': '' } },
    onUpdate: () => setDirty(true),
  });
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  const signers = (settings.data?.signatories ?? []).filter((s) => s.active && s.validNow && (!binding || s.mayBind));
  const recips = (xs: Recip[], role: 'to' | 'cc') => xs.filter((r) => r.name.trim()).map((r) => ({ role, name: r.name.trim(), title: r.title.trim() || null, organization: r.organization.trim() || null, email: r.email.trim() || null, contactId: r.contactId }));
  const body = () => ({
    legalEntityId: entity, projectId: projectId || null, direction, kind, lang: letterLang, subject: subject.trim(), body: editor?.getJSON() as LNode, layout, closing: closing.trim() || null,
    classification: cls, urgency, binding, replyRequired: reply, dueOn: reply && dueOn ? dueOn : null, parties: [...recips(to, 'to'), ...recips(cc, 'cc')], links,
    access: cls === 'normal' ? [] : access, reviewers, signerId: signer || null, attachments: att.files.map((f) => f.id),
  });
  const valid = !!entity && !!subject.trim() && recips(to, 'to').length > 0 && !att.busy;
  const save = async (): Promise<string> => {
    if (letter) { await api('PUT', `/correspondence/letters/${letter.id}`, { body: { ...body(), expectedVersion: letter.version } }); return letter.id; }
    const r = await api<{ id: string }>('POST', '/correspondence/letters', { body: body() }); return r.id;
  };
  const doSave = async (then?: 'submit') => {
    try {
      const lid = await save(); setDirty(false); invalidate('correspondence');
      if (then === 'submit') {
        const fresh = await api<Letter>('GET', `/correspondence/letters/${lid}`);
        await api('POST', `/correspondence/letters/${lid}/submit`, { body: { expectedVersion: fresh.version } });
        invalidate('correspondence'); toast(C.done.submitted);
      } else toast(C.done.saved);
      navigate(`/correspondence/${lid}`);
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  const showPreview = async () => { setPreview('loading'); try { setPreview(await fetchBytes('/correspondence/letters/preview', body())); } catch (e) { setPreview(null); const m = errorText(t, e); if (m) toast(m, 'danger'); } };
  const L = layout;
  const setL = (f: (l: LetterLayout) => LetterLayout) => { layoutTouched.current = true; setLayout((l) => cleanLayout(f(l), rtl ? 'rtl' : 'ltr')); setDirty(true); };

  return (
    <section className="mx-auto w-full max-w-[1400px] px-3 pb-40 pt-4 md:pb-24">
      <style>{LETTER_CSS}</style>
      <div className="grid gap-4 xl:grid-cols-[22rem_minmax(0,1fr)]">
        {/* ---------------- the letter's details */}
        <div className="flex flex-col gap-3 xl:sticky xl:top-16 xl:max-h-[calc(100vh-5rem)] xl:overflow-y-auto xl:pe-1 [&>*]:shrink-0">
          <Panel title={C.details}>
            <div className="flex flex-col gap-3">
              <SelectField label={C.project} value={projectId} onChange={setProject} options={[...places.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })), ...(companyWide.length ? [{ value: '', label: C.companyWide }] : [])]} />
              {!projectId && <SelectField label={C.entity} value={le} onChange={setLe} options={companyWide.map((e) => ({ value: e.id, label: e.name }))} />}
              <div className="grid grid-cols-2 gap-2">
                <SelectField label={C.cols.direction} value={direction} onChange={(v) => setDirection(v as 'out' | 'internal')} options={[{ value: 'out', label: C.dirs.out }, { value: 'internal', label: C.dirs.internal }]} />
                <SelectField label={C.kind} value={kind} onChange={setKind} options={Object.entries(C.kinds).map(([k, v]) => ({ value: k, label: v }))} />
              </div>
              <SelectField label={C.letterLang} value={letterLang} onChange={(v) => setLetterLang(v as 'fa' | 'en' | 'fr')} options={[{ value: 'fa', label: 'فارسی' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }]} />
              {replyTo && <p className="rounded-lg bg-surface-2 px-2 py-1.5 text-xs" data-reply-to>{C.linkKinds['reply-to']} <bdi dir="ltr">{replyTo.number}</bdi></p>}
            </div>
          </Panel>
          <Panel title={C.toLabel}>
            <RecipList list={to} setList={(x) => { setTo(x); setDirty(true); }} testid="to" />
          </Panel>
          <Panel title={C.ccLabel}>
            <RecipList list={cc} setList={(x) => { setCc(x); setDirty(true); }} testid="cc" allowEmpty />
          </Panel>
          <Panel title={C.signatureTitle}>
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={binding} onChange={(e) => setBinding(e.target.checked)} className="size-4" />{C.binding}</label>
              <SelectField label={C.signer} value={signer} onChange={setSigner} options={[{ value: '', label: '—' }, ...signers.map((s) => ({ value: s.userId, label: `${s.name ?? s.userId.slice(0, 8)}${s.title ? ` · ${s.title}` : ''}` }))]} />
              {settings.data && signers.length === 0 && <p className="text-2xs text-warning" data-no-signatory>{C.noSignatory}</p>}
              <PeoplePicker label={C.reviewers} value={reviewers} onChange={setReviewers} people={people.data?.items ?? []} testid="reviewers" />
              <TextField label={C.closing} value={closing} onChange={setClosing} optional />
              <StampControls layout={L} setL={setL} rtl={rtl} />
            </div>
          </Panel>
          <Panel title={C.handling}>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                <SelectField label={C.classification} value={cls} onChange={(v) => setCls(v as typeof cls)} options={(['normal', 'confidential', 'secret'] as const).map((k) => ({ value: k, label: C.classes[k] }))} />
                <SelectField label={C.urgency} value={urgency} onChange={(v) => setUrgency(v as typeof urgency)} options={(['normal', 'urgent', 'immediate'] as const).map((k) => ({ value: k, label: C.urgencies[k] }))} />
              </div>
              {cls !== 'normal' && <PeoplePicker label={C.accessList} value={access} onChange={setAccess} people={people.data?.items ?? []} testid="access" />}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reply} onChange={(e) => setReply(e.target.checked)} className="size-4" data-reply-required />{C.replyRequired}</label>
              {reply && <TextField label={C.dueOn} value={dueOn} onChange={setDueOn} type="date" optional hint={C.dueAfterSend} />}
            </div>
          </Panel>
          <Panel title={C.attachments}><UploadBox u={att} label={C.attachments} title={subject || C.attachment} testid="attachments" /></Panel>
        </div>

        {/* ---------------- the page */}
        <div className="min-w-0">
          <TextField label={C.subject} value={subject} onChange={(v) => { setSubject(v); setDirty(true); }} large />
          {editor && <Toolbar editor={editor} layout={L} setL={setL} rtl={rtl} />}
          <div className="overflow-x-auto rounded-xl bg-surface-3/60 p-4 scroll-thin max-sm:p-1" data-page-scroller>
            <div dir={rtl ? 'rtl' : 'ltr'} className="relative mx-auto bg-white text-black shadow-xl ring-1 ring-black/10 max-sm:!min-h-0 max-sm:!w-full max-sm:!px-4 max-sm:!pb-6" lang={letterLang}
              style={{ width: '210mm', minHeight: '297mm', padding: `${L.margin.top}mm ${L.margin.side}mm ${L.margin.bottom}mm`, fontFamily: FONT_CSS[L.font], fontSize: `${L.size}pt`, lineHeight: L.lineHeight, ['--para-space' as string]: `${L.paraSpace}em` }} data-a4>
              <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-[12mm] pt-[8mm] text-[9pt] text-neutral-400" style={{ height: `${Math.max(L.margin.top - 6, 14)}mm` }} aria-hidden>
                <span className="rounded border border-dashed border-neutral-300 px-2 py-1">{C.letterheadArea}</span>
              </div>
              <div className="pointer-events-none absolute text-[9pt] text-neutral-500" style={{ top: `${L.meta.y}mm`, [L.meta.side]: `${L.meta.x}mm` }} aria-hidden data-meta-box>
                <div>{C.pdfLabels.number}: —</div><div>{C.pdfLabels.date}: —</div><div>{C.pdfLabels.attachments}: {att.files.length || '—'}</div>
              </div>
              {cls !== 'normal' && <p className="mb-1 text-[10pt] font-bold text-red-700">{C.classes[cls]}</p>}
              <div className="mb-3" aria-label={C.toLabel}>{recips(to, 'to').map((r, i) => <div key={i}><b>{[r.title, r.name].filter(Boolean).join(' ')}</b>{r.organization && <div>{r.organization}</div>}</div>)}</div>
              <p className="mb-2 font-bold">{C.pdfLabels.subject}: {subject}</p>
              {replyTo && <p className="mb-2 text-[0.92em]">{C.pdfLabels.inReplyTo} {replyTo.senderRef ?? replyTo.number}</p>}
              {editor && <DragHandle editor={editor} className="text-neutral-400"><span className="grid size-5 cursor-grab place-items-center rounded hover:bg-neutral-100" title={C.dragHint}><GripVertical className="size-4" /></span></DragHandle>}
              <EditorContent editor={editor} />
              <SignatureBlock layout={L} setL={setL} rtl={rtl} closing={closing} signerName={signers.find((s) => s.userId === signer)?.name ?? null} signerTitle={signers.find((s) => s.userId === signer)?.title ?? null} />
              {recips(cc, 'cc').length > 0 && <div className="mt-4 text-[0.9em]"><b>{C.pdfLabels.cc}:</b>{recips(cc, 'cc').map((c, i) => <div key={i}>- {[c.title, c.name, c.organization ? `(${c.organization})` : ''].filter(Boolean).join(' ')}</div>)}</div>}
            </div>
          </div>
        </div>
      </div>
      {/* ---------------- the actions, always in reach (thumb on a phone) */}
      <div className="fixed inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 px-3 py-2 backdrop-blur md:bottom-0" data-composer-actions>
        <div className="mx-auto grid max-w-[1400px] grid-cols-3 items-center gap-2 sm:flex sm:justify-end [&_button]:min-w-0 [&_button]:max-sm:px-2 [&_button]:max-sm:text-xs">
          {dirty && <span className="max-sm:hidden"><Badge tone="warning" data-dirty>{C.unsaved}</Badge></span>}
          <Button variant="ghost" size="lg" onClick={() => void showPreview()} disabled={!valid} data-preview><Eye className="size-4 shrink-0" /><span className="truncate max-sm:hidden">{C.previewPdf}</span><span className="truncate sm:hidden">{C.previewShort}</span></Button>
          <Button variant="secondary" size="lg" onClick={() => void doSave()} disabled={!valid} data-save><Save className="size-4 shrink-0" /><span className="truncate max-sm:hidden">{C.saveDraft}</span><span className="truncate sm:hidden">{C.saveShort}</span></Button>
          <Button size="lg" onClick={() => void doSave('submit')} disabled={!valid || !signer} data-save-submit title={!signer ? C.chooseSigner : undefined}><Send className="size-4 shrink-0" /><span className="truncate max-sm:hidden">{C.saveSubmit}</span><span className="truncate sm:hidden">{C.submitShort}</span></Button>
        </div>
      </div>
      {preview && <FormDialog open wide onOpenChange={(o) => { if (!o) setPreview(null); }} title={C.previewPdf} description={C.previewHelp} submitLabel={t.common.close} onSubmit={async () => setPreview(null)}>
        <div data-preview-pdf><PdfPages blob={preview === 'loading' ? null : preview} label={C.previewPdf} width={640} /></div>
      </FormDialog>}
    </section>
  );
}

/* ---------------------------------------------------------------- the toolbar */
function Toolbar({ editor, layout, setL, rtl }: { editor: Editor; layout: LetterLayout; setL: (f: (l: LetterLayout) => LetterLayout) => void; rtl: boolean }) {
  const { t } = useT();
  const C = t.cor;
  const T = C.tb;
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); editor.on('selectionUpdate', f); editor.on('transaction', f); return () => { editor.off('selectionUpdate', f); editor.off('transaction', f); }; }, [editor]);
  const btn = (label: string, icon: React.ReactNode, on: () => void, active = false, testid?: string) => (
    <button type="button" aria-label={label} title={label} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={on} data-tb={testid}
      className={cn('grid size-9 place-items-center rounded-md text-fg-2 hover:bg-surface-2 hover:text-fg', active && 'bg-accent/15 text-accent-text')}>{icon}</button>
  );
  const sel = (label: string, value: string, options: { value: string; label: string }[], on: (v: string) => void, testid: string, w = 'w-24') => (
    <select aria-label={label} title={label} value={value} onChange={(e) => on(e.target.value)} className={cn('h-9 rounded-md border border-line-input bg-surface px-1 text-sm', w)} data-tb={testid}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
  );
  const size = String(parseFloat(String(editor.getAttributes('textStyle').fontSize ?? '')) || layout.size);
  const lineH = String(editor.getAttributes('paragraph').lineHeight ?? layout.lineHeight);
  const sep = <span className="mx-0.5 h-6 w-px bg-line" aria-hidden />;
  return (
    <div className="sticky top-12 z-20 my-2 flex flex-wrap items-center gap-0.5 rounded-xl border border-line bg-surface/95 p-1 shadow-sm backdrop-blur" role="toolbar" aria-label={T.label} data-toolbar>
      {btn(T.undo, <Undo2 className="size-4" />, () => editor.chain().focus().undo().run(), false, 'undo')}
      {btn(T.redo, <Redo2 className="size-4" />, () => editor.chain().focus().redo().run(), false, 'redo')}
      {sep}
      {sel(T.font, layout.font, [{ value: 'vazirmatn', label: T.fonts.vazirmatn }, { value: 'naskh', label: T.fonts.naskh }], (v) => setL((l) => ({ ...l, font: v as LetterLayout['font'] })), 'font', 'w-28')}
      {sel(T.size, size, FONT_SIZES.map((s) => ({ value: String(s), label: `${s}` })), (v) => editor.chain().focus().setFontSize(`${v}pt`).run(), 'size', 'w-16')}
      {sep}
      {btn(T.bold, <Bold className="size-4" />, () => editor.chain().focus().toggleBold().run(), editor.isActive('bold'), 'bold')}
      {btn(T.italic, <Italic className="size-4" />, () => editor.chain().focus().toggleItalic().run(), editor.isActive('italic'), 'italic')}
      {btn(T.underline, <Underline className="size-4" />, () => editor.chain().focus().toggleUnderline().run(), editor.isActive('underline'), 'underline')}
      {btn(T.strike, <Strikethrough className="size-4" />, () => editor.chain().focus().toggleStrike().run(), editor.isActive('strike'), 'strike')}
      <span className="flex items-center gap-0.5 px-1" role="group" aria-label={T.color}>{COLORS.map((c) => <button key={c} type="button" aria-label={`${T.color} ${c}`} onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setColor(c).run()} className="size-5 rounded-full ring-1 ring-black/20" style={{ background: c }} />)}</span>
      <span className="flex items-center gap-0.5 px-1" role="group" aria-label={T.highlight}><Highlighter className="size-4 text-fg-2" />{HIGHLIGHTS.map((c) => <button key={c} type="button" aria-label={`${T.highlight} ${c}`} onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleHighlight({ color: c }).run()} className="size-5 rounded ring-1 ring-black/20" style={{ background: c }} />)}</span>
      {sep}
      {btn(T.right, <AlignRight className="size-4" />, () => editor.chain().focus().setTextAlign('right').run(), editor.isActive({ textAlign: 'right' }), 'align-right')}
      {btn(T.center, <AlignCenter className="size-4" />, () => editor.chain().focus().setTextAlign('center').run(), editor.isActive({ textAlign: 'center' }), 'align-center')}
      {btn(T.left, <AlignLeft className="size-4" />, () => editor.chain().focus().setTextAlign('left').run(), editor.isActive({ textAlign: 'left' }), 'align-left')}
      {btn(T.justify, <AlignJustify className="size-4" />, () => editor.chain().focus().setTextAlign('justify').run(), editor.isActive({ textAlign: 'justify' }), 'align-justify')}
      {sel(T.lineHeight, lineH, LINE_HEIGHTS.map((s) => ({ value: String(s), label: `↕ ${s}` })), (v) => editor.chain().focus().updateAttributes('paragraph', { lineHeight: Number(v) }).run(), 'line-height', 'w-20')}
      {sel(T.paraSpace, String(layout.paraSpace), ['0', '0.2', '0.4', '0.6', '1', '1.5'].map((s) => ({ value: s, label: `¶ ${s}` })), (v) => setL((l) => ({ ...l, paraSpace: Number(v) })), 'para-space', 'w-20')}
      {btn(T.indentMore, rtl ? <IndentDecrease className="size-4" /> : <IndentIncrease className="size-4" />, () => indent(editor, 1), false, 'indent')}
      {btn(T.indentLess, rtl ? <IndentIncrease className="size-4" /> : <IndentDecrease className="size-4" />, () => indent(editor, -1), false, 'outdent')}
      {sep}
      {btn(T.bullets, <List className="size-4" />, () => editor.chain().focus().toggleBulletList().run(), editor.isActive('bulletList'), 'bullets')}
      {btn(T.numbers, <ListOrdered className="size-4" />, () => editor.chain().focus().toggleOrderedList().run(), editor.isActive('orderedList'), 'numbers')}
      {btn(T.table, <Table2 className="size-4" />, () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), false, 'table')}
      {editor.isActive('table') && <>
        <Button size="xs" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().addRowAfter().run()} data-tb="row-add">{T.rowAdd}</Button>
        <Button size="xs" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().addColumnAfter().run()} data-tb="col-add">{T.colAdd}</Button>
        <Button size="xs" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().deleteRow().run()}>{T.rowDel}</Button>
        <Button size="xs" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().deleteColumn().run()}>{T.colDel}</Button>
        <Button size="xs" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().deleteTable().run()}>{T.tableDel}</Button>
      </>}
      {sep}
      {btn(T.moveUp, <ArrowUp className="size-4" />, () => { moveBlock(editor, -1); editor.commands.focus(); }, false, 'move-up')}
      {btn(T.moveDown, <ArrowDown className="size-4" />, () => { moveBlock(editor, 1); editor.commands.focus(); }, false, 'move-down')}
    </div>
  );
}

/* ---------------------------------------------------------------- signature and stamp on the page */
const PX_PER_MM = 96 / 25.4;
/* the editor's page looks like the PDF: paragraph spacing, lists and tables as Typst draws them */
const LETTER_CSS = `.letter-body p{margin:0 0 var(--para-space)}.letter-body p:empty::after,.letter-body p>br.ProseMirror-trailingBreak:only-child{content:'';}
.letter-body ul{list-style:disc;padding-inline-start:1.4em;margin:0 0 var(--para-space)}.letter-body ol{list-style:decimal;padding-inline-start:1.6em;margin:0 0 var(--para-space)}
.letter-body[lang=fa] ol,[lang=fa] .letter-body ol{list-style:persian}
.letter-body table{border-collapse:collapse;width:100%;margin:0 0 var(--para-space);table-layout:fixed}.letter-body td,.letter-body th{border:.5pt solid #5a5a5a;padding:4pt 5pt;vertical-align:top}
.letter-body th{background:#eee;font-weight:700}.letter-body .selectedCell{background:#dbeafe}.letter-body .column-resize-handle{position:absolute;inset-inline-end:-2px;top:0;bottom:0;width:4px;background:#60a5fa;pointer-events:none}
.letter-body .tableWrapper{overflow-x:auto}.letter-body td,.letter-body th{position:relative}.letter-body mark{border-radius:2px;padding:0 1px}`;
function SignatureBlock({ layout, setL, rtl, closing, signerName, signerTitle }: { layout: LetterLayout; setL: (f: (l: LetterLayout) => LetterLayout) => void; rtl: boolean; closing: string; signerName: string | null; signerTitle: string | null }) {
  const { t, fmt } = useT();
  const C = t.cor;
  const S = layout.signature; const st = layout.stamp;
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const down = (e: RPE<HTMLDivElement>) => { if (!st) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, dx: st.dx, dy: st.dy }; };
  const move = (e: RPE<HTMLDivElement>) => { const d = drag.current; if (!d) return; setL((l) => ({ ...l, stamp: l.stamp && { ...l.stamp, dx: d.dx + (e.clientX - d.x) / PX_PER_MM, dy: d.dy + (e.clientY - d.y) / PX_PER_MM } })); };
  const key = (e: React.KeyboardEvent) => {
    if (!st) return; const step = e.shiftKey ? 2 : 0.5; const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const v = m[e.key]; if (!v) return; e.preventDefault(); setL((l) => ({ ...l, stamp: l.stamp && { ...l.stamp, dx: l.stamp.dx + v[0], dy: l.stamp.dy + v[1] } }));
  };
  const align = S.side === 'center' ? 'center' : S.side === 'left' ? 'flex-start' : 'flex-end';
  return (
    <div className="mt-6" dir="ltr" style={{ display: 'flex', justifyContent: align }} data-signature-block>
      <div style={{ width: `${S.width}mm` }} className="relative text-center" dir={rtl ? 'rtl' : 'ltr'}>
        {closing && <div>{closing}</div>}
        <div className="relative mx-auto my-1 grid place-items-center rounded border border-dashed border-neutral-400 text-[8pt] text-neutral-500" style={{ width: '80%', height: `${S.height}mm` }} data-signature-area>{C.pdfLabels.signature}
          {st && <div role="slider" tabIndex={0} aria-label={C.stampPlace} aria-valuetext={`${fmt.num(st.dx)} ، ${fmt.num(st.dy)} mm`} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onKeyDown={key}
            className="absolute grid cursor-move touch-none place-items-center rounded-full border-2 border-dashed border-blue-500/70 bg-blue-500/5 text-[8pt] text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            style={{ width: `${st.size}mm`, height: `${st.size}mm`, left: `calc(50% + ${st.dx}mm - ${st.size / 2}mm)`, top: `calc(50% + ${st.dy}mm - ${st.size / 2}mm)`, zIndex: st.layer === 'front' ? 2 : 0 }} data-stamp-handle>{C.pdfLabels.stamp}</div>}
        </div>
        {signerName && <div className="font-bold">{signerName}</div>}{signerTitle && <div>{signerTitle}</div>}
      </div>
    </div>
  );
}

function StampControls({ layout, setL, rtl }: { layout: LetterLayout; setL: (f: (l: LetterLayout) => LetterLayout) => void; rtl: boolean }) {
  const { t, fmt } = useT();
  const C = t.cor;
  const S = layout.signature; const st = layout.stamp;
  const nudge = (dx: number, dy: number) => setL((l) => ({ ...l, stamp: l.stamp && { ...l.stamp, dx: l.stamp.dx + dx, dy: l.stamp.dy + dy } }));
  return (
      <div className="flex flex-col gap-2 text-sm" data-stamp-controls>
                <select aria-label={C.signSide} value={S.side} onChange={(e) => setL((l) => ({ ...l, signature: { ...l.signature, side: e.target.value as 'left' | 'center' | 'right' } }))} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm">{(['right', 'center', 'left'] as const).map((s) => <option key={s} value={s}>{C.sides[s]}</option>)}</select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={!!st} onChange={(e) => setL((l) => ({ ...l, stamp: e.target.checked ? defaultLayout(rtl ? 'rtl' : 'ltr').stamp : null }))} />{C.withStamp}</label>
        {st && <>
          <select aria-label={C.stampLayer} value={st.layer} onChange={(e) => setL((l) => ({ ...l, stamp: l.stamp && { ...l.stamp, layer: e.target.value as 'front' | 'back' } }))} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm" data-stamp-layer><option value="front">{C.layers.front}</option><option value="back">{C.layers.back}</option></select>
          <div className="flex flex-wrap gap-1">{(Object.keys(C.presets) as (keyof typeof C.presets)[]).map((k) => <button key={k} type="button" className="h-8 rounded-lg bg-surface-2 px-2 text-xs hover:bg-surface-3" onClick={() => setL((l) => ({ ...l, stamp: l.stamp && { ...l.stamp, ...PRESETS[k](S.height) } }))} data-stamp-preset={k}>{C.presets[k]}</button>)}</div>
          <div className="grid grid-cols-3 gap-0.5" role="group" aria-label={C.stampPlace}>
            <span /><button type="button" className="h-8 rounded-lg bg-surface-2 hover:bg-surface-3" aria-label={C.nudge.up} onClick={() => nudge(0, -0.5)}>↑</button><span />
            <button type="button" className="h-8 rounded-lg bg-surface-2 hover:bg-surface-3" aria-label={C.nudge.left} onClick={() => nudge(-0.5, 0)}>←</button>
            <span className="num self-center text-center text-xs" data-stamp-pos>{fmt.num(st.dx)}، {fmt.num(st.dy)}</span>
            <button type="button" className="h-8 rounded-lg bg-surface-2 hover:bg-surface-3" aria-label={C.nudge.right} onClick={() => nudge(0.5, 0)}>→</button>
            <span /><button type="button" className="h-8 rounded-lg bg-surface-2 hover:bg-surface-3" aria-label={C.nudge.down} onClick={() => nudge(0, 0.5)}>↓</button><span />
          </div>
          <label className="flex items-center gap-1">{C.stampSize}<input type="range" min={15} max={60} step={0.5} value={st.size} onChange={(e) => setL((l) => ({ ...l, stamp: l.stamp && { ...l.stamp, size: Number(e.target.value) } }))} className="w-20" aria-label={C.stampSize} /></label>
        </>}
      </div>
  );
}
const PRESETS: Record<'over' | 'below' | 'beside', (h: number) => { dx: number; dy: number }> = {
  over: () => ({ dx: 8, dy: 2 }),
  below: (h) => ({ dx: 0, dy: h / 2 + 10 }),
  beside: () => ({ dx: 34, dy: 0 }),
};

/* ---------------------------------------------------------------- recipients and people */
function RecipList({ list, setList, testid, allowEmpty }: { list: Recip[]; setList: (x: Recip[]) => void; testid: string; allowEmpty?: boolean }) {
  const { t } = useT();
  const C = t.cor;
  const set = (i: number, p: Partial<Recip>) => setList(list.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className="flex flex-col gap-2" data-recipients={testid}>
      {list.map((r, i) => (
        <div key={i} className="flex flex-col gap-1.5 rounded-lg border border-line p-2" data-recipient={i}>
          <ContactSearch value={r.name} onChange={(name) => set(i, { name, contactId: null })} onPick={(c) => set(i, { name: c.name, title: c.title ?? '', organization: c.organization ?? '', email: c.email ?? '', contactId: c.id })} label={`${C.name} ${i + 1}`} />
          <div className="grid grid-cols-2 gap-1.5">
            <input value={r.title} onChange={(e) => set(i, { title: e.target.value })} placeholder={C.titlePh} aria-label={C.personTitle} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm" />
            <input value={r.organization} onChange={(e) => set(i, { organization: e.target.value })} placeholder={C.organization} aria-label={C.organization} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm" />
          </div>
          <input value={r.email} onChange={(e) => set(i, { email: e.target.value })} placeholder={C.email} aria-label={C.email} dir="ltr" className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm" />
          {(allowEmpty || list.length > 1) && <button type="button" className="self-end text-2xs text-fg-2 hover:text-danger" onClick={() => setList(list.filter((_, j) => j !== i))}>{t.common.remove}</button>}
        </div>
      ))}
      <Button size="sm" variant="subtle" onClick={() => setList([...list, blank()])} data-add-recipient={testid}>+ {C.addRecipient}</Button>
    </div>
  );
}
function ContactSearch({ value, onChange, onPick, label }: { value: string; onChange: (v: string) => void; onPick: (c: Contact) => void; label: string }) {
  const { t } = useT();
  const C = t.cor;
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false);
  useEffect(() => { const h = setTimeout(() => setQ(value.trim()), 250); return () => clearTimeout(h); }, [value]);
  const r = useResource((signal) => (q.length >= 2 && open ? api<{ items: Contact[] }>('GET', `/correspondence/contacts?q=${encodeURIComponent(q)}`, { signal }) : Promise.resolve({ items: [] })), [q, open], ['correspondence-contacts']);
  const items = r.data?.items ?? [];
  return (
    <div className="relative">
      <input value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); }} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder={C.namePh} aria-label={label} className="h-9 w-full rounded-lg border border-line-input bg-surface px-2 text-sm" role="combobox" aria-expanded={open && items.length > 0} />
      {open && items.length > 0 && <ul className="absolute inset-x-0 top-10 z-30 max-h-56 overflow-auto rounded-lg border border-line bg-surface shadow-lg" role="listbox">{items.map((c) => (
        <li key={c.id} role="option" aria-selected={false}><button type="button" className="w-full px-2 py-1.5 text-start text-sm hover:bg-surface-2" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(c); setOpen(false); }}>{c.name}{c.organization && <span className="text-fg-2"> · {c.organization}</span>}</button></li>))}</ul>}
    </div>
  );
}
function PeoplePicker({ label, value, onChange, people, testid }: { label: string; value: string[]; onChange: (v: string[]) => void; people: { userId: string; displayName: string | null }[]; testid: string }) {
  const names = useMemo(() => new Map(people.map((p) => [p.userId, p.displayName ?? p.userId.slice(0, 8)])), [people]);
  return (
    <div className="flex flex-col gap-1" data-people={testid}>
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-1">{value.map((u) => <Badge key={u} tone="neutral">{names.get(u)}<button type="button" aria-label={`× ${names.get(u)}`} onClick={() => onChange(value.filter((x) => x !== u))} className="ms-1">×</button></Badge>)}</div>
      <select aria-label={label} value="" onChange={(e) => { if (e.target.value) onChange([...value, e.target.value]); }} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm">
        <option value="">+</option>{people.filter((p) => !value.includes(p.userId)).map((p) => <option key={p.userId} value={p.userId}>{p.displayName ?? p.userId.slice(0, 8)}</option>)}
      </select>
    </div>
  );
}
