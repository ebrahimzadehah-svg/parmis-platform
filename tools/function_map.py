"""Build a map of where each top-level function / view / action is defined and
later redefined, in script load order.

Usage: python3 -I tools/function_map.py baseline/src docs/phase0

Regex based, so it is an approximation: it finds the common patterns used in
this code base (function declarations, `x = function`, `x = (..) =>`, the
wrap pattern `const x0 = x; x = function`, VIEWS.x = {...}, ACT['x'] = ...).
"""
import json, re, sys
from collections import defaultdict
from pathlib import Path

src, out = Path(sys.argv[1]), Path(sys.argv[2])
man = json.loads((src / 'MANIFEST.json').read_text(encoding='utf-8'))
files = [b for b in man['blocks'] if b.get('file', '') and b['file'].endswith('.js')]

DECL = re.compile(r'^\s*(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(')
CONSTFN = re.compile(r'^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)')
WRAP = re.compile(r'(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)\s*;\s*\2\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>)')
REASSIGN = re.compile(r'(?:^|[;{(\s])(?<![.\w$])([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b')
WINASSIGN = re.compile(r'window\.([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>)')
VIEW = re.compile(r'^\s*VIEWS\.([A-Za-z_$][\w$]*)\s*=')
ACT = re.compile(r"ACT\[['\"]([^'\"]+)['\"]\]\s*=")

defs = defaultdict(list)   # name -> [(kind, file, origLine)]
views = defaultdict(list)
acts = defaultdict(list)
for b in files:
    a = b['lines'][0]
    text = (src / b['file']).read_text(encoding='utf-8').split('\n')
    for k, line in enumerate(text):
        orig = a + k
        if len(line) > 4000:
            line = line[:4000]
        m = DECL.match(line)
        if m: defs[m.group(1)].append(('define', b['file'], orig))
        m = CONSTFN.match(line)
        if m: defs[m.group(1)].append(('define', b['file'], orig))
        for m in WRAP.finditer(line):
            defs[m.group(2)].append(('wrap', b['file'], orig))
        wrapped = {m.group(2) for m in WRAP.finditer(line)}
        for m in REASSIGN.finditer(line):
            n = m.group(1)
            if n in ('const', 'let', 'var', 'return') or n in wrapped: continue
            if re.search(rf'(?:const|let|var)\s+{re.escape(n)}\s*=', line): continue
            # A reassignment still CHAINS to the previous version when that version was
            # captured in a variable shortly before (e.g. `const c0 = hrCalc;` ... `hrCalc = function`).
            cap = re.compile(rf'(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*{re.escape(n)}\s*[;,]')
            back = text[max(0, k - 40):k + 1]
            kind = 'wrap' if any(cap.search(x[:4000]) for x in back) else 'replace'
            defs[n].append((kind, b['file'], orig))
        for m in WINASSIGN.finditer(line):
            defs[m.group(1)].append(('window', b['file'], orig))
        m = VIEW.match(line)
        if m: views[m.group(1)].append((b['file'], orig))
        for m in ACT.finditer(line):
            acts[m.group(1)].append((b['file'], orig))

changed = {n: v for n, v in defs.items() if len(v) > 1 and any(k != 'define' for k, _, _ in v)}
multi_def = {n: v for n, v in defs.items() if sum(1 for k, _, _ in v if k == 'define') > 1}
mviews = {n: v for n, v in views.items() if len(v) > 1}
macts = {n: v for n, v in acts.items() if len(v) > 1}

data = {'functions': {n: v for n, v in defs.items()}, 'views': views, 'actions': acts}
(out / 'function_map.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')

L = ['# Function Map — نسخه‌ی فعلی (تولید خودکار)', '',
     f"منبع: فایل‌های استخراج‌شده در `baseline/src` از فایل مبنا (SHA-256 `{man['sha256'][:16]}…`). شماره‌ی خط‌ها مربوط به فایل HTML اصلی است.", '',
     'روش: جست‌وجوی الگو (Regex)، پس **تقریبی** است. الگوهای شناسایی‌شده: تعریف تابع، `x = function`، بسته‌بندی (wrap: نسخه‌ی قبلی در متغیری نگه داشته و صدا زده می‌شود؛ یعنی **همه‌ی لایه‌ها فعال‌اند** و باید به ترتیب منتقل شوند؛ تشخیص: نگه‌داشتن نسخه‌ی قبلی در ۴۰ خط پیش از بازتعریف)، جایگزینی کامل (replace: نسخه‌ی قبلی نگه داشته نشده)، `window.x = …`، `VIEWS.x = …`، `ACT[\'x\'] = …`. توابعی که داخل closure تعریف شده‌اند هم شمرده می‌شوند، پس ممکن است چند «تعریف» هم‌نام در واقع دو تابع محلی جدا باشند.', '',
     'داده‌ی کامل (همه‌ی توابع) در `function_map.json`.', '',
     '## آمار', '',
     f'- نام‌های تابع شناسایی‌شده: **{len(defs)}**',
     f'- توابعی که بعد از تعریف، بسته‌بندی یا جایگزین شده‌اند: **{len(changed)}**',
     f"- تعداد کل بسته‌بندی‌ها (wrap): **{sum(1 for v in defs.values() for k,_,_ in v if k=='wrap')}**",
     f"- تعداد کل جایگزینی‌ها (replace / window): **{sum(1 for v in defs.values() for k,_,_ in v if k in ('replace','window'))}**",
     f'- نام‌هایی که بیش از یک بار با `function`/`const` تعریف شده‌اند: **{len(multi_def)}**',
     f'- صفحه‌ها (`VIEWS`): **{len(views)}**، که **{len(mviews)}** تای آن‌ها بیش از یک بار تعریف شده‌اند',
     f'- عملیات (`ACT`): **{len(acts)}**، که **{len(macts)}** تای آن‌ها بیش از یک بار تعریف شده‌اند', '',
     '**قاعده برای انتقال:** رفتار نهایی هر تابع = آخرین تعریف یا جایگزینی + همه‌ی بسته‌بندی‌های بعد از آن، به ترتیب بارگذاری. برای هر تابع زیر، آخرین ردیف «نسخه‌ی فعال» است و تست مشخصه باید روی رفتار نهایی گرفته شود، نه روی تعریف اول.', '',
     '## توابعی که بعد از تعریف تغییر کرده‌اند (به ترتیب تعداد تغییر)', '',
     '| تابع | تعداد تغییر | تعریف اول | نسخه‌ی فعال (آخرین تغییر) | زنجیره |', '|---|---:|---|---|---|']
def loc(f, l): return f'`{f}`:{l}'
for n, v in sorted(changed.items(), key=lambda kv: -len(kv[1])):
    first = next((x for x in v if x[0] == 'define'), v[0])
    last = v[-1]
    chain = ' → '.join(k for k, _, _ in v)
    if len(chain) > 120: chain = chain[:117] + '…'
    L.append(f'| `{n}` | {len(v)-1} | {loc(first[1], first[2])} | {last[0]} در {loc(last[1], last[2])} | {chain} |')
L += ['', '## صفحه‌هایی که بیش از یک بار تعریف شده‌اند', '', '| صفحه | محل‌ها |', '|---|---|']
for n, v in sorted(mviews.items()):
    L.append(f'| `{n}` | ' + '، '.join(loc(f, l) for f, l in v) + ' |')
L += ['', '## عملیاتی که بیش از یک بار تعریف شده‌اند', '', f'{len(macts)} مورد؛ فهرست کامل در `function_map.json` (کلید `actions`). ۴۰ مورد اول:', '', '| عملیات | تعداد تعریف | آخرین محل |', '|---|---:|---|']
for n, v in sorted(macts.items(), key=lambda kv: -len(kv[1]))[:40]:
    L.append(f'| `{n}` | {len(v)} | {loc(*v[-1])} |')
(out / 'FUNCTION_MAP.md').write_text('\n'.join(L) + '\n', encoding='utf-8')
print(len(defs), len(changed), len(multi_def), len(views), len(mviews), len(acts), len(macts))
