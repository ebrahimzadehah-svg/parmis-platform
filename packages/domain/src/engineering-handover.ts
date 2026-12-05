/* The handover of a project's documents, E-2d (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 12). Pure rules: is a
   document ready to be handed over, how ready the register is, and what a handover book holds. Practice benchmarked in
   docs/modules/engineering-research: EXPRO gives every document a handover index (its section of the handover book) and
   a reason for issue "Issued for Handover"; Iran's general conditions (art. 22) want as-built drawings, approved by the
   consultant, with the operation and maintenance manuals, before provisional handover (art. 39); the final data book
   collects the approved documents of every party under an index. */
import { currentRevision, finalApproval, type CodeDef, type RevFacts } from './engineering';

export type HandoverGap = 'not-issued' | 'as-built-missing' | 'not-approved' | 'open-comments';
export interface HandoverDoc { docType: string; status: 'active' | 'cancelled'; handoverRequired: boolean; needsCode: boolean; openComments: number }
/* the document types whose final state is as built (a drawing, a model) */
export const AS_BUILT_TYPES: readonly string[] = ['drawing', 'model'];

/* Ready when its current revision is the final one: as built for a drawing or a model (where the project asks for as
   built), approved where a code is needed (the client's, or ours for a vendor's document), with no comment left open.
   A cancelled document, or one the project keeps out of the handover, is not counted. */
export function handoverGaps(d: HandoverDoc, revs: readonly RevFacts[], codes: readonly CodeDef[], asBuiltRequired: boolean): HandoverGap[] | null {
  if (d.status === 'cancelled' || !d.handoverRequired) return null;
  const cur = currentRevision(revs);
  if (!cur) return ['not-issued'];
  const out: HandoverGap[] = [];
  if (asBuiltRequired && AS_BUILT_TYPES.includes(d.docType) && cur.purpose !== 'ABD') out.push('as-built-missing');
  if (d.needsCode && !finalApproval(cur.clientCode, codes)) out.push('not-approved');
  if (d.openComments > 0) out.push('open-comments');
  return out;
}

/* the register's readiness, overall and by section: documents counted, ready, the share ready */
export interface Readiness { counted: number; ready: number; share: number | null; gaps: Record<HandoverGap, number> }
export function readiness(rows: readonly { section: string; gaps: HandoverGap[] | null }[]): { all: Readiness; bySection: (Readiness & { section: string })[] } {
  const one = (xs: readonly { gaps: HandoverGap[] | null }[]): Readiness => {
    const c = xs.filter((x) => x.gaps !== null);
    const g: Record<HandoverGap, number> = { 'not-issued': 0, 'as-built-missing': 0, 'not-approved': 0, 'open-comments': 0 };
    for (const x of c) for (const k of x.gaps!) g[k]++;
    const ready = c.filter((x) => x.gaps!.length === 0).length;
    return { counted: c.length, ready, share: c.length ? Math.round((ready / c.length) * 1000) / 1000 : null, gaps: g };
  };
  const sections = [...new Set(rows.map((r) => r.section))].sort();
  return { all: one(rows), bySection: sections.map((s) => ({ section: s, ...one(rows.filter((r) => r.section === s)) })).filter((x) => x.counted > 0) };
}

/* A handover book: the documents of its scope in the order of the index (section, then number), each at its current
   revision; whatever is not ready is listed apart, never silently left out. */
export interface BookLine { documentId: string; number: string; title: string; section: string; ready: boolean; gaps: HandoverGap[] }
export function bookIndex<T extends BookLine>(lines: readonly T[]): { included: T[]; missing: T[] } {
  const sorted = [...lines].sort((a, b) => a.section.localeCompare(b.section) || a.number.localeCompare(b.number));
  return { included: sorted.filter((l) => l.ready), missing: sorted.filter((l) => !l.ready) };
}
/* the section a document is filed under: the one given, else its discipline */
export const sectionOf = (d: { handoverSection: string | null; discipline: string }) => (d.handoverSection?.trim() || d.discipline);
