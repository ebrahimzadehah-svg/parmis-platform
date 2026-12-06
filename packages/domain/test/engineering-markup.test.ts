import { describe, expect, it } from 'vitest';
import { boxFrom, carriedFile, drawableMime, markIssues, MIN_SIDE, type Mark, type SheetFile } from '../src/engineering-markup';

const pdf: SheetFile = { id: 'p', name: 'A-101-B.pdf', mime: 'application/pdf' };
const png: SheetFile = { id: 'i', name: 'detail.png', mime: 'image/png' };
const doc: SheetFile = { id: 'w', name: 'calc.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
const M = (o: Partial<Mark>): Mark => ({ fileId: 'p', page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.1, ...o });

describe('markup on the sheet (E-2i)', () => {
  it('a box is on a drawable file of the revision, on a page that exists for its kind, inside the sheet and not a point', () => {
    expect(markIssues(M({}), [pdf, png])).toEqual([]);
    expect(markIssues(M({ page: 12 }), [pdf])).toEqual([]);
    expect(markIssues(M({ fileId: 'i' }), [pdf, png])).toEqual([]);
    /* an image has one page */
    expect(markIssues(M({ fileId: 'i', page: 2 }), [png])).toEqual(['page']);
    expect(markIssues(M({ page: 0 }), [pdf])).toEqual(['page']);
    expect(markIssues(M({ page: 1.5 }), [pdf])).toEqual(['page']);
    expect(markIssues(M({ page: 10000 }), [pdf])).toEqual(['page']);
    /* not a file of the revision, or one the page cannot draw */
    expect(markIssues(M({ fileId: 'x' }), [pdf])).toEqual(['file']);
    expect(markIssues(M({ fileId: 'w' }), [pdf, doc])).toEqual(['file']);
    /* the box: inside, from edge to edge allowed, never a point */
    expect(markIssues(M({ x: 0, y: 0, w: 1, h: 1 }), [pdf])).toEqual([]);
    expect(markIssues(M({ x: 0.8, w: 0.3 }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ y: 0.95, h: 0.1 }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ x: -0.01 }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ y: -0.01 }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ w: MIN_SIDE / 2 }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ h: MIN_SIDE / 2 }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ w: MIN_SIDE }), [pdf])).toEqual([]);
    expect(markIssues(M({ x: Number.NaN }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ h: Number.POSITIVE_INFINITY }), [pdf])).toEqual(['box']);
    expect(markIssues(M({ fileId: 'x', page: 0, w: 0 }), [pdf])).toEqual(['file', 'page', 'box']);
  });
  it('the files a box can be drawn on', () => {
    expect(drawableMime('application/pdf')).toBe(true);
    expect(drawableMime('image/svg+xml')).toBe(true);
    expect(drawableMime('image/tiff')).toBe(false);
    expect(drawableMime('text/plain')).toBe(false);
  });
  it('a drag gives the box between its two points in any direction, held inside the sheet; a click gives none', () => {
    expect(boxFrom({ x: 0.1, y: 0.2 }, { x: 0.4, y: 0.5 })).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.3 });
    expect(boxFrom({ x: 0.4, y: 0.5 }, { x: 0.1, y: 0.2 })).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.3 });
    expect(boxFrom({ x: 0.4, y: 0.2 }, { x: 0.1, y: 0.5 })).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.3 });
    expect(boxFrom({ x: -0.2, y: 0.9 }, { x: 0.3, y: 1.4 })).toEqual({ x: 0, y: 0.9, w: 0.3, h: 0.1 });
    expect(boxFrom({ x: 0.123456, y: 0.2 }, { x: 0.3, y: 0.4 })).toEqual({ x: 0.1235, y: 0.2, w: 0.1765, h: 0.2 });
    expect(boxFrom({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.7 })).toBeNull();
    expect(boxFrom({ x: 0.5, y: 0.5 }, { x: 0.7, y: 0.501 })).toBeNull();
    expect(boxFrom({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.505 })).toEqual({ x: 0.5, y: 0.5, w: 0.005, h: 0.005 });
    /* whatever it gives is a valid box */
    const b = boxFrom({ x: 0.9, y: -3 }, { x: 7, y: 0.2 })!;
    expect(markIssues({ fileId: 'p', page: 1, ...b }, [pdf])).toEqual([]);
  });
  it('the earlier revision\'s sheet on the next revision: the same name, else the same place when both have as many sheets, else none', () => {
    const p2: SheetFile = { id: 'p2', name: 'a-101-b.PDF', mime: 'application/pdf' };
    expect(carriedFile('p', [pdf], [p2])).toBe('p2');
    /* renamed with the revision */
    const c: SheetFile = { id: 'c', name: 'A-101-C.pdf', mime: 'application/pdf' };
    expect(carriedFile('p', [pdf], [c])).toBe('c');
    /* the same name wins over the same place */
    const d: SheetFile = { id: 'd', name: 'detail.png', mime: 'image/png' };
    expect(carriedFile('i', [pdf, png], [c, d])).toBe('d');
    expect(carriedFile('i', [png, pdf], [c, d])).toBe('d');
    /* in the same place, but not the same kind: none */
    expect(carriedFile('p', [pdf, png], [d, { id: 'e', name: 'x.pdf', mime: 'application/pdf' }])).toBeNull();
    /* other files do not count among the sheets */
    expect(carriedFile('p', [doc, pdf], [c])).toBe('c');
    /* a different number of sheets and no name in common: none */
    expect(carriedFile('p', [pdf], [c, d])).toBeNull();
    /* not a sheet of the earlier revision */
    expect(carriedFile('w', [doc, pdf], [c])).toBeNull();
    expect(carriedFile('zz', [pdf], [c])).toBeNull();
  });
});
