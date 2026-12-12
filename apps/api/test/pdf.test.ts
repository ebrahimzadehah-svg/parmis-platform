import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultLayout, letterTypst, textDoc, type LetterPrint } from '@pax/domain';
import { joinPdfs, pdfPages, picturesToPdf, typesetPdf } from '../src/kernel/pdf';

/* COR-1 (ADR-093): the letter becomes a vector PDF with embedded fonts (text, not a picture); scans become a PDF;
   PDFs join page by page. */
const fx = (n: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', n)));
const ascii = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const letter = (issued: boolean, paras = 3): LetterPrint => ({
  lang: 'fa', title: 'نامه', issued, number: issued ? 'P1-OUT-1405-0001' : null, date: issued ? '۱۴۰۵/۰۹/۲۰' : null, attachments: 'ندارد',
  to: [{ name: 'رضایی', title: 'جناب آقای', organization: 'کارفرما' }], subject: 'اعلام تأخیر', references: [], body: textDoc(Array.from({ length: paras }, () => 'با سلام و احترام، به استحضار می‌رساند که تحویل مصالح به تعویق افتاده است.').join('\n')),
  closing: 'با احترام', signer: { name: 'مدیرعامل', title: null, signature: '/sig.png' }, stamp: '/stamp.png', cc: [], attachmentList: [], classification: null, urgency: null,
  labels: { number: 'شماره', date: 'تاریخ', attachments: 'پیوست', subject: 'موضوع', cc: 'رونوشت', attachmentList: 'پیوست‌ها', draft: 'پیش‌نویس', page: 'صفحه', of: 'از', seal: 'امضای درون PAX', signature: 'جای امضا', stamp: 'جای مهر' },
  layout: defaultLayout('rtl'), letterhead: { mode: 'generated', firstPageOnly: true, name: 'شرکت نمونه' },
});

describe('PDF engine', () => {
  it('typesets a letter with embedded fonts and the signature images', async () => {
    const pdf = await typesetPdf(letterTypst(letter(true)), { '/sig.png': fx('sig.png'), '/stamp.png': fx('stamp.png') });
    const s = ascii(pdf);
    expect(s.startsWith('%PDF-')).toBe(true);
    expect(s).toMatch(/\/FontFile2|\/FontFile3/);
    expect(s).toMatch(/\/Subtype\s*\/Image/);
    expect(await pdfPages(pdf)).toBe(1);
  }, 60_000);
  it('a draft has the same pages as the issued letter and no image', async () => {
    const d = await typesetPdf(letterTypst(letter(false, 40)), {});
    const i = await typesetPdf(letterTypst(letter(true, 40)), { '/sig.png': fx('sig.png'), '/stamp.png': fx('stamp.png') });
    expect(await pdfPages(d)).toBe(await pdfPages(i));
    expect(await pdfPages(d)).toBeGreaterThan(1);
    expect(ascii(d)).not.toMatch(/\/Subtype\s*\/Image/);
  }, 60_000);
  it('a missing file is a clean refusal, and the next letter does not see the previous one\'s files', async () => {
    await expect(typesetPdf(letterTypst(letter(true)), {})).rejects.toMatchObject({ slug: 'pdf-failed' });
    await typesetPdf(letterTypst(letter(true)), { '/sig.png': fx('sig.png'), '/stamp.png': fx('stamp.png') });
    await expect(typesetPdf(letterTypst(letter(true)), {})).rejects.toMatchObject({ slug: 'pdf-failed' });
  }, 60_000);
  it('two scanned pages become one two-page PDF; a HEIC is refused', async () => {
    const pdf = await picturesToPdf([{ mime: 'image/png', bytes: fx('sig.png') }, { mime: 'image/png', bytes: fx('stamp.png') }], 'scan');
    expect(await pdfPages(pdf)).toBe(2);
    await expect(picturesToPdf([{ mime: 'image/heic', bytes: fx('sig.png') }], 'x')).rejects.toMatchObject({ slug: 'file-type-not-allowed' });
  }, 60_000);
  it('joins PDFs and names the part that cannot be read', async () => {
    const a = await typesetPdf(letterTypst(letter(false)), {});
    const r = await joinPdfs([{ name: 'a', bytes: a }, { name: 'broken', bytes: new TextEncoder().encode('%PDF-1.4 nothing') }, { name: 'b', bytes: a }], 'bundle');
    expect(r.skipped).toEqual(['broken']);
    expect(await pdfPages(r.bytes)).toBe(2);
  }, 60_000);
});
