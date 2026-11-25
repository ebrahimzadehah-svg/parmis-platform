"""Remove every piece of real company / project data that is built into the
Parmis code, leaving only the application's structure (ADR-004).

Works on the full HTML export as a list of lines. Removed lines are replaced by
empty lines (the first one by a marker comment), so every line number in the
documentation still points at the same place in the original file.

Each rule is anchored on exact text and asserts it matched, so a different
baseline export fails loudly instead of being half-cleaned.

The real-data dump on line 620 is handled by the callers (it is dropped by
extract_baseline.py and replaced by an empty database in build_synthetic.py).
"""
import importlib.util as _ilu
from pathlib import Path

_spec = _ilu.spec_from_file_location('synthetic_sample', Path(__file__).with_name('synthetic_sample.py'))
_ss = _ilu.module_from_spec(_spec); _spec.loader.exec_module(_ss)

MARK = '/* [removed by tools/sanitize.py: real project/company data, ADR-004] */'


def _find(lines, needle, start=0, startswith=False):
    for i in range(start, len(lines)):
        l = lines[i]
        if (l.startswith(needle) if startswith else needle in l):
            return i
    raise AssertionError(f'sanitize: anchor not found: {needle[:60]!r}')


def _blank(lines, a, b):
    """Blank lines a..b inclusive (0-based)."""
    for i in range(a, b + 1):
        lines[i] = ''
    lines[a] = MARK


def _block_to_next_header(lines, header):
    a = _find(lines, header, startswith=True)
    b = a + 1
    while not lines[b].startswith('/* '):
        b += 1
    _blank(lines, a, b - 1)
    return a, b - 1


def _replace_in(lines, old, new, count=None):
    n = 0
    for i, l in enumerate(lines):
        if old in l:
            n += l.count(old)
            lines[i] = l.replace(old, new)
    assert n and (count is None or n == count), f'sanitize: {old[:50]!r} found {n} times'
    return n


def sanitize(lines):
    """Return (lines, report). `lines` is the full export split on '\\n'."""
    lines = list(lines)
    rep = []

    # 1. Built-in sample project (real project WBS + contract) -> fictional (ADR-003)
    i = _find(lines, 'const SAMPLE=', startswith=True)
    lines[i] = _ss.js_line(); rep.append(('SAMPLE (data.js)', i + 1, 'replaced with fictional sample'))

    # 2. Company identity defaults in the contracts register
    i = _find(lines, "co: { n: 'شرکت پارمیس طراحان پاسارگاد'")
    lines[i] = "    co: { n: 'نام شرکت', nid: '', reg: '', rep: '', repRole: 'مدیر عامل', addr: '', tel: '' } };"
    assert "return { pre: 'PTP'" in lines[i - 1]
    lines[i - 1] = lines[i - 1].replace("pre: 'PTP'", "pre: 'CO'")
    rep.append(('Company identity (crDefCfg)', i + 1, 'name, national id, reg. no, CEO, address, phone removed'))

    # 3. Seed lists taken from the real sample project / real contracts
    for name in ('CR_SEED', 'QTY_SEED', 'RES_SEED'):
        i = _find(lines, f'const {name} = [', startswith=True)
        assert lines[i].rstrip().endswith('];'), name
        lines[i] = f'const {name} = [];'; rep.append((name, i + 1, 'emptied'))
    i = _find(lines, 'const DL_SEED = [', startswith=True)
    j = i + 1
    while lines[j].strip() != '];':
        j += 1
    _blank(lines, i, j); lines[i] = 'const DL_SEED = []; ' + MARK
    rep.append(('DL_SEED', i + 1, f'emptied (lines {i + 1}-{j + 1})'))

    # 4. One-time seed of a real price proposal into the head office
    i = _find(lines, '/* پیشنهاد قیمت «اوگر و کاشت پایه‌ها در ژاکت بتنی»')
    j = i + 1
    while lines[j] != '})();':
        j += 1
    _blank(lines, i, j); rep.append(('Real price proposal seed (es_auger1)', i + 1, f'lines {i + 1}-{j + 1}'))

    # 5. One-time patches bound to a real project (fix.js)
    a, b = _block_to_next_header(lines, '/* ۹. بازبینی WBS، برآورد و بسته‌ی استعلام سازه')
    rep.append(('fix.js #9: WBS/estimate/RFQ revision of a real project', a + 1, f'lines {a + 1}-{b + 1}'))
    i = _find(lines, '/* یک‌بار: اصلاح نظر MTO ترانسفورماتور')
    j = i + 1
    while lines[j] != '  });':
        j += 1
    _blank(lines, i, j); rep.append(('fix.js: MTO comment patch of a real project', i + 1, f'lines {i + 1}-{j + 1}'))
    a, b = _block_to_next_header(lines, '/* ۲۶. پارت ۶')
    rep.append(('fix.js #26: real document-review comments', a + 1, f'lines {a + 1}-{b + 1}'))
    i = _find(lines, "if (P && P.id === 'pmv8174h8js9' && drAdmin() && P.imp && !P.imp.crs6)")
    j = _find(lines, 'P.imp.crs7 = { at: Date.now() }', i) + 1
    assert lines[j].strip() == '}', lines[j][:40]
    _blank(lines, i, j); rep.append(('fix.js #27: comment clean-up of a real project', i + 1, f'lines {i + 1}-{j + 1}'))
    a, b = _block_to_next_header(lines, '/* ۵۸. برآورد کابل‌کشی')
    rep.append(('fix.js #58: real cable estimate + market rate sheet', a + 1, f'lines {a + 1}-{b + 1}'))

    # 6. UI text that names real sites or describes the real sample
    _replace_in(lines, 'کارگاه اترس', 'کارگاه نمونه', 3)
    _replace_in(lines, '(از قرارداد فنس فرمهین)', '(قالب حذف شد: از یک قرارداد واقعی بود)', 1)
    _replace_in(lines, '1405-ATRS-PTP-EL-TR-0002', '1405-PRJ-CO-EL-TR-0002', 1)
    _replace_in(lines, 'همان برنامه‌ای که در فایل WBS خودتان بود: ۴۶۱ ردیف، ۸ فاز، ۳۹ نقطه‌ی عطف و ۱۵ ردیف قراردادی؛ با تاریخ‌هایی که دقیقاً با فایل اکسل یکسان است.',
                'یک پروژه‌ی نمونه‌ی کاملاً ساختگی برای آشنایی با برنامه.', 1)
    _replace_in(lines, 'باز کردن نمونه: نیروگاه ۳ مگاواتی', 'باز کردن نمونه: نیروگاه ۲ مگاواتی (ساختگی)', 1)
    _replace_in(lines, "'نمونه‌ی نیروگاه خورشیدی (از فایل شما)', 'همان ساختار ۴۶۱ ردیفی WBS شما با تمام وابستگی‌ها، ۳۹ نقطه‌ی عطف و ۱۵ ردیف قراردادی؛ مناسب پروژه‌های مشابه که می‌خواهید ویرایش کنید.'",
                "'نمونه‌ی نیروگاه خورشیدی (ساختگی)', 'یک برنامه‌ی نمونه‌ی ساختگی با وابستگی‌ها، نقاط عطف و ردیف‌های قراردادی.'", 1)
    _replace_in(lines, 'در نمونه‌ی نیروگاه، مدت‌ها از فایل شما می‌آید (تحویل موقت حدود ۱۷۸ روز پس از شروع).',
                'در نمونه‌ی نیروگاه، مدت‌ها از خود نمونه می‌آید.', 1)
    rep.append(('UI text', None, 'real site names and real-sample descriptions replaced'))
    return lines, rep


if __name__ == '__main__':
    import sys
    src = Path(sys.argv[1]).read_text(encoding='utf-8').split('\n')
    _, report = sanitize(src)
    for r in report:
        print(r)
