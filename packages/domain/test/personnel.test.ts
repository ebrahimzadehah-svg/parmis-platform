/* F-070: the personnel file, the required documents and the import of a staff list */
import { describe, expect, it } from 'vitest';
import { ibanValid, mapStaffHeader, missingDocs, parseStaffRows, profileIssues, readDate } from '../src/personnel';

describe('personnel file (F-070)', () => {
  it('checks the national id, the IBAN, the mobile and the birth date', () => {
    expect(ibanValid('IR820540102680020817909002')).toBe(true);
    expect(ibanValid('IR820540102680020817909003')).toBe(false);
    expect(ibanValid('IR۸۲۰۵۴۰۱۰۲۶۸۰۰۲۰۸۱۷۹۰۹۰۰۲')).toBe(true);
    expect(profileIssues({ nationalId: '0012345678', iban: 'IR820540102680020817909002', mobile: '09121234567', birthDate: '1990-05-01' }, '2026-12-19')).toEqual(['national-id']);
    expect(profileIssues({ nationalId: '0013542419', mobile: '0912', birthDate: '2030-01-01', children: -1 }, '2026-12-19')).toEqual(['mobile', 'birth-date', 'children']);
  });
  it('a required document missing, or every copy of it expired, is listed; one not required is not', () => {
    const types = [{ key: 'id-card', required: true, expires: false }, { key: 'medical', required: true, expires: true }, { key: 'photo', required: false, expires: false }];
    expect(missingDocs(types, [], '2026-12-19')).toEqual([{ key: 'id-card', why: 'missing' }, { key: 'medical', why: 'missing' }]);
    expect(missingDocs(types, [{ typeKey: 'id-card', validUntil: null }, { typeKey: 'medical', validUntil: '2026-06-30' }], '2026-12-19')).toEqual([{ key: 'medical', why: 'expired' }]);
    expect(missingDocs(types, [{ typeKey: 'id-card', validUntil: null }, { typeKey: 'medical', validUntil: '2026-06-30' }, { typeKey: 'medical', validUntil: '2027-06-30' }], '2026-12-19')).toEqual([]);
  });
  it('reads Persian and Gregorian dates', () => {
    expect(readDate('1405/01/01')).toBe('2026-03-21');
    expect(readDate('۱۳۷۰/۰۵/۱۲')).toBe('1991-08-03');
    expect(readDate('2026-03-21')).toBe('2026-03-21');
    expect(readDate('21/03/2026')).toBe('2026-03-21');
    expect(readDate('2026-02-30')).toBeNull();
    expect(readDate('next week')).toBeNull();
  });
  it('maps the legacy Persian column titles with or without spaces and half-spaces, and reads the rows with their checks', () => {
    const head = ['ردیف', 'نام', 'نام خانوادگی', 'نام‌پدر', 'کد ملی', 'تاریخ تولد', 'شماره بیمه', 'شبا', 'وضعیت تأهل', 'تعداد فرزند', 'تاریخ استخدام', 'کد پرسنلی'];
    const col = mapStaffHeader(head);
    expect(col).toMatchObject({ firstName: 1, lastName: 2, fatherName: 3, nationalId: 4, birthDate: 5, insuranceNo: 6, iban: 7, marital: 8, children: 9, hireDate: 10, staffCode: 11 });
    const { rows } = parseStaffRows([head,
      ['1', 'علی', 'رضایی', 'محمد', '۰۰۱۳۵۴۲۴۱۹', '1370/05/12', '12345678', 'IR820540102680020817909002', 'متأهل', '2', '1400/01/15', 'P-01'],
      ['2', '', '', '', '', '', '', '', '', '', '', ''],
      ['3', 'سارا', 'احمدی', '', '0012345678', 'bad', '', '', 'مجرد', '', '', ''],
    ], '2026-12-19');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ line: 2, fullName: 'علی رضایی', staffCode: 'P-01', hireDate: '2021-04-04', issues: [] });
    expect(rows[0]!.profile).toMatchObject({ nationalId: '0013542419', birthDate: '1991-08-03', marital: 'married', children: 2, insuranceNo: '12345678' });
    expect(rows[1]!.issues).toEqual(['birthDate:date', 'national-id']);
    expect(parseStaffRows([['foo', 'bar'], ['x', 'y']], '2026-12-19').unknownHeader).toBe(true);
  });
});
