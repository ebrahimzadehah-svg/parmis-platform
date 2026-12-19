/* F-070: the personnel file. The fields of the legacy staff bank (name, father's name, national and ID-card numbers,
   insurance number, birth date and place, place of issue, job title, IBAN, mobile, address, marital status, children,
   the 720-day insurance condition, hire date), their checks, the company's checklist of required documents, and the
   reading of an Excel or CSV list of staff by its column titles (as the legacy import did: Persian titles, written
   with or without spaces and half-spaces). Pure. */
import { nationalIdValid } from './ir-tax';
import { dn2iso, j2dn } from './legacy/dates.js';

export interface PersonnelProfile {
  firstName: string | null; lastName: string | null; fatherName: string | null; nationalId: string | null; idNumber: string | null;
  birthDate: string | null; birthPlace: string | null; issuePlace: string | null; gender: 'male' | 'female' | null; marital: 'single' | 'married' | null;
  children: number | null; insuranceNo: string | null; insured720: boolean | null; education: string | null; mobile: string | null; phone: string | null;
  address: string | null; emergencyContact: string | null; iban: string | null; military: string | null; nationality: string | null;
}
export type ProfileIssue = 'national-id' | 'iban' | 'mobile' | 'birth-date' | 'children';

const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/** an Iranian IBAN: IR and 24 digits, its check digits right (ISO 13616, mod 97) */
export function ibanValid(raw: string | null | undefined): boolean {
  const s = latin(String(raw ?? '')).replace(/\s/g, '').toUpperCase();
  if (!/^IR\d{24}$/.test(s)) return false;
  const re = `${s.slice(4)}1827${s.slice(2, 4)}`; /* I=18, R=27 */
  let m = 0; for (const c of re) m = (m * 10 + Number(c)) % 97;
  return m === 1;
}

export function profileIssues(p: Partial<PersonnelProfile>, today: string): ProfileIssue[] {
  const out: ProfileIssue[] = [];
  if (p.nationalId && !nationalIdValid(p.nationalId)) out.push('national-id');
  if (p.iban && !ibanValid(p.iban)) out.push('iban');
  if (p.mobile && !/^09\d{9}$/.test(latin(p.mobile).replace(/\D/g, ''))) out.push('mobile');
  if (p.birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate) || p.birthDate > today || p.birthDate < '1900-01-01')) out.push('birth-date');
  if (p.children !== null && p.children !== undefined && (!Number.isInteger(p.children) || p.children < 0 || p.children > 20)) out.push('children');
  return out;
}

/* ---------------------------------------------------------------- required documents */
export interface PersonnelDocType { key: string; required: boolean; expires: boolean }
export interface EmployeeDoc { typeKey: string; validUntil: string | null }
/** the required documents an employee lacks, or whose copy expired (a document that expires and has no date counts as held) */
export function missingDocs(types: readonly PersonnelDocType[], docs: readonly EmployeeDoc[], today: string): { key: string; why: 'missing' | 'expired' }[] {
  const out: { key: string; why: 'missing' | 'expired' }[] = [];
  for (const t of types.filter((x) => x.required)) {
    const mine = docs.filter((d) => d.typeKey === t.key);
    if (!mine.length) out.push({ key: t.key, why: 'missing' });
    else if (t.expires && mine.every((d) => d.validUntil !== null && d.validUntil < today)) out.push({ key: t.key, why: 'expired' });
  }
  return out;
}

/* ---------------------------------------------------------------- the import of a list of staff */
export type ImportField = 'fullName' | 'firstName' | 'lastName' | 'fatherName' | 'nationalId' | 'idNumber' | 'insuranceNo' | 'birthDate' | 'birthPlace' | 'issuePlace'
  | 'position' | 'iban' | 'mobile' | 'address' | 'marital' | 'insured720' | 'children' | 'hireDate' | 'staffCode' | 'gender';
/* the column titles as companies write them (Persian, English, French), compared without spaces or half-spaces */
const HEADERS: [ImportField, RegExp][] = [
  ['fullName', /^(نامونامخانوادگی|نامکامل|fullname|name|nomcomplet)$/], ['firstName', /^(نام|firstname|prénom|prenom)$/], ['lastName', /^(نامخانوادگی|lastname|surname|nom)$/],
  ['fatherName', /(نامپدر|fathername|nomdupère)/], ['nationalId', /(کدملی|nationalid|codenational)/], ['idNumber', /(شمارهشناسنامه|idnumber|idcard)/], ['insuranceNo', /(شمارهبیمه|insuranceno|insurancenumber|nsécu)/],
  ['birthDate', /(تاریختولد|birthdate|dateofbirth|datedenaissance)/], ['birthPlace', /(محلتولد|birthplace|lieudenaissance)/], ['issuePlace', /(محلصدور|placeofissue)/],
  ['position', /^(سمت|عنوانشغلی|jobtitle|position|poste)$/], ['iban', /(شبا|شمارهحساب|iban)/], ['mobile', /(موبایل|تلفنهمراه|شمارهتماس|mobile|phone|téléphone)/], ['address', /(آدرس|نشانی|address|adresse)/],
  ['marital', /(وضعیتتاهل|وضعیتتأهل|maritalstatus|situationfamiliale)/], ['insured720', /(720|۷۲۰)/], ['children', /(تعدادفرزند|children|enfants)/],
  ['hireDate', /(تاریخشروعبکار|تاریخشروعبهکار|تاریخاستخدام|hiredate|datedembauche)/], ['staffCode', /(کدپرسنلی|شمارهپرسنلی|staffcode|matricule)/], ['gender', /(جنسیت|gender|sexe)/],
];
const norm = (h: string) => h.replace(/[\u200c\u200f\u200e\s_\-.]/g, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[أإ]/g, 'ا').toLowerCase();

/** the column of each known field in a header row (the first match wins; an unknown title is ignored) */
export function mapStaffHeader(header: readonly string[]): Partial<Record<ImportField, number>> {
  const out: Partial<Record<ImportField, number>> = {};
  header.forEach((h, i) => { const n = norm(String(h ?? '')); if (!n) return; const hit = HEADERS.find(([k, re]) => !(k in out) && re.test(n)); if (hit) out[hit[0]] = i; });
  return out;
}

/** a date written as 2026-03-21, 1405/01/01 (Persian) or 21/03/2026, read into an ISO day; null when not a date */
export function readDate(raw: unknown): string | null {
  const s = latin(String(raw ?? '')).trim();
  let m = /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(s);
  if (m) {
    const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
    if (y >= 1300 && y <= 1500 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return dn2iso(j2dn(y, mo, d)) as string;
    if (y >= 1900 && y <= 2100) { const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso ? null : iso; }
    return null;
  }
  m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s);
  if (m) return readDate(`${m[3]}-${m[2]}-${m[1]}`);
  return null;
}

export interface StaffImportRow { line: number; fullName: string; staffCode: string | null; hireDate: string | null; position: string | null; profile: Partial<PersonnelProfile>; issues: string[] }
/** the rows of a staff list read through its header (the first row): each with its checks; a row without a name is skipped */
export function parseStaffRows(rows: readonly (readonly string[])[], today: string): { rows: StaffImportRow[]; unknownHeader: boolean } {
  const head = rows[0] ?? [];
  const col = mapStaffHeader(head);
  if (col.fullName === undefined && col.firstName === undefined && col.nationalId === undefined) return { rows: [], unknownHeader: true };
  const out: StaffImportRow[] = [];
  rows.slice(1).forEach((r, k) => {
    const get = (f: ImportField) => { const i = col[f]; return i === undefined ? '' : String(r[i] ?? '').trim(); };
    const digits = (f: ImportField) => latin(get(f)).replace(/\D/g, '');
    const fullName = (get('fullName') || [get('firstName'), get('lastName')].filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim();
    if (!fullName) return;
    const issues: string[] = [];
    const date = (f: ImportField) => { const v = get(f); if (!v) return null; const d = readDate(v); if (!d) issues.push(`${f}:date`); return d; };
    const marital = get('marital') ? (/مت[اأآ]?ه?ل|married|marié/i.test(get('marital')) ? 'married' : 'single') : null;
    const insured720 = get('insured720') ? !/^(0|خیر|ندارد|no|non)$/i.test(get('insured720')) : null;
    const gender = get('gender') ? (/زن|female|femme|^f$/i.test(get('gender')) ? 'female' : 'male') : null;
    const childrenRaw = digits('children');
    const profile: Partial<PersonnelProfile> = {
      firstName: get('firstName') || null, lastName: get('lastName') || null, fatherName: get('fatherName') || null, nationalId: digits('nationalId') || null, idNumber: latin(get('idNumber')) || null,
      insuranceNo: digits('insuranceNo') || null, birthDate: date('birthDate'), birthPlace: get('birthPlace') || null, issuePlace: get('issuePlace') || null,
      iban: latin(get('iban')).replace(/\s/g, '').toUpperCase() || null, mobile: digits('mobile') || null, address: get('address') || null, marital: marital as PersonnelProfile['marital'],
      insured720, children: childrenRaw ? Number(childrenRaw) : null, gender: gender as PersonnelProfile['gender'],
    };
    issues.push(...profileIssues(profile, today));
    out.push({ line: k + 2, fullName: fullName.slice(0, 200), staffCode: latin(get('staffCode')) || null, hireDate: date('hireDate'), position: get('position') || null, profile, issues });
  });
  return { rows: out, unknownHeader: false };
}
