/* Amounts in words (F-8, GL-28: the owner's "rial or toman" warning). An Iranian amount is read back in words and in
   toman beside the figure, so a toman typed where rials are meant (ten times too small) is seen at once. Pure and exact:
   integers up to 999 trillion, as written on cheques and contracts. */
const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const HUNDREDS = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'هزار میلیارد'];

function under1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100); const r = n % 100;
  if (h) parts.push(HUNDREDS[h]!);
  if (r >= 10 && r < 20) parts.push(TEENS[r - 10]!);
  else {
    if (Math.floor(r / 10)) parts.push(TENS[Math.floor(r / 10)]!);
    if (r % 10) parts.push(ONES[r % 10]!);
  }
  return parts.join(' و ');
}

/** an integer in Persian words ("یک میلیون و دویست هزار"); null for anything that is not a whole number in range */
export function persianWords(value: string | number | bigint): string | null {
  const s = String(value).replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (!/^\d+$/.test(s) || s.length > 15) return null;
  let n = BigInt(s);
  if (n === 0n) return 'صفر';
  const groups: number[] = [];
  while (n > 0n) { groups.push(Number(n % 1000n)); n /= 1000n; }
  const words = groups.map((g, i) => (g ? `${under1000(g)}${SCALES[i] ? ` ${SCALES[i]}` : ''}` : '')).reverse().filter(Boolean);
  return words.join(' و ');
}

/** rials to toman (one toman = ten rials): the exact figure, with a remainder of rials when not divisible */
export function rialToToman(rial: string): { toman: string; rest: string } | null {
  const s = rial.replace(/[,٬\s]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = BigInt(s);
  return { toman: (n / 10n).toString(), rest: (n % 10n).toString() };
}
