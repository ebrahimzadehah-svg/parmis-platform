/* One Excel download for the project-controls pages (cash flow, histograms, CBS, the full schedule export): the
   workbook is written in the browser by @pax/domain writeXlsx (right to left for Persian). */
import { writeXlsx } from '@pax/domain';

export type Sheet = { name: string; rows: (string | number | null)[][]; widths?: number[] };
export function downloadXlsx(file: string, sheets: Sheet[], rtl: boolean): string {
  const name = `${file.replace(/[^\w.-]+/g, '_')}.xlsx`;
  const data = writeXlsx(sheets.map((s) => ({ ...s, name: s.name.slice(0, 31), rtl })));
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return name;
}
