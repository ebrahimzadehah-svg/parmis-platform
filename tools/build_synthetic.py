"""Rebuild a runnable offline copy of the baseline with a synthetic database.

Usage: python3 -I tools/build_synthetic.py <export.html> <out_dir>

Keeps every line of the original export except line 620 (the real data dump),
which is replaced by a synthetic dump: fictional test users and no records.

Legacy Baseline Testing only (ADR-005): open the page with ?as=<key> to act as
one of the fictional users below (default: owner). All users share the same
browser database, like they would share the real server database.
All real data built into the code is removed first by tools/sanitize.py (ADR-003, ADR-004).
"""
import json, sys
from pathlib import Path
import importlib.util as _ilu
_spec = _ilu.spec_from_file_location('sanitize', Path(__file__).with_name('sanitize.py'))
_san = _ilu.module_from_spec(_spec); _spec.loader.exec_module(_san)

src, out = Path(sys.argv[1]), Path(sys.argv[2])
lines = src.read_text(encoding='utf-8').split('\n')
assert lines[619].startswith('<script>window.__PARMIS_DUMP='), 'unexpected layout: line 620 is not the dump'
USERS = [  # key, 22-char id suffix, display name, owner?
    ('owner', 'SYNTHOWNER', 'مدیر سیستم نمونه', True),
    ('pm', 'SYNTHPM', 'مدیر پروژه‌ی نمونه', False),
    ('fin', 'SYNTHFIN', 'مدیر مالی نمونه', False),
    ('sup', 'SYNTHSUP', 'سرپرست کارگاه نمونه', False),
    ('emp', 'SYNTHEMP', 'کارمند نمونه', False),
    ('ext', 'SYNTHEXT', 'مشاور بیرونی نمونه', False),
]
uid = lambda tag: 'u_' + tag + '0' * (21 - len(tag)) + '1'
profiles = {uid(t): {'name': n, 'email': k + '@example.test'} for k, t, n, _ in USERS}
users = {k: {'id': uid(t), 'name': n, 'email': k + '@example.test', 'owner': o} for k, t, n, o in USERS}
dump = {'v': 1, 'at': 1700000000000, 'cols': {}, 'miss': [], 'me': users['owner'], 'profiles': profiles, 'fx': None}
pick_user = (";(function(){var m=/[?&]as=([a-z]+)/.exec(location.search),U=" + json.dumps(users, ensure_ascii=False)
             + ";if(m&&U[m[1]])window.__PARMIS_DUMP.me=U[m[1]];})()")
lines, _report = _san.sanitize(lines)
lines[619] = '<script>window.__PARMIS_DUMP=' + json.dumps(dump, ensure_ascii=False) + pick_user + ';</script>'
lines[4] = lines[4].replace('پارمیس (آفلاین', 'پارمیس (داده‌ی ساختگی').replace('<title>پارمیس (آفلاین', '<title>پارمیس (داده‌ی ساختگی')
out.mkdir(parents=True, exist_ok=True)
(out / 'index.html').write_text('\n'.join(lines), encoding='utf-8')
print('written', out / 'index.html')
