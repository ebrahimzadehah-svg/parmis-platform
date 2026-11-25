"""Split the Parmis offline export into separate, read-only source files.

Usage: python3 -I tools/extract_baseline.py <export.html> <out_dir>

The real-data dump (window.__PARMIS_DUMP) is never written out, and all real
data built into the code is removed first by tools/sanitize.py (ADR-003, ADR-004).
"""
import hashlib, json, re, sys
from pathlib import Path
import importlib.util as _ilu
_spec = _ilu.spec_from_file_location('sanitize', Path(__file__).with_name('sanitize.py'))
_san = _ilu.module_from_spec(_spec); _spec.loader.exec_module(_san)

src, out = Path(sys.argv[1]), Path(sys.argv[2])
raw = src.read_bytes()
text = raw.decode('utf-8')
lines, _report = _san.sanitize(text.split('\n'))
out.mkdir(parents=True, exist_ok=True)

# Top-level <script>/<style> blocks: a block starts on a line that begins with
# the tag and ends at the first line that starts with the matching close tag.
blocks, i = [], 0
while i < len(lines):
    m = re.match(r'<(script|style)(\s[^>]*)?>', lines[i])
    if not m:
        i += 1; continue
    tag, start = m.group(1), i
    j = i
    while j < len(lines) and f'</{tag}>' not in lines[j]:
        j += 1
    blocks.append((tag, start + 1, j + 1, (m.group(2) or '').strip()))
    i = j + 1

def label(tag, a, b, attrs, body):
    if 'window.__PARMIS_DUMP=' in body[:200]:
        return None
    if tag == 'style':
        return 'app.css' if 'appcss' in attrs else f'style-{a}.css'
    head = body[:600]
    if 'const SAMPLE=' in head: return 'data.js'
    if 'core.js —' in head: return 'app.js'
    m = re.search(r'([a-z0-9][a-z0-9.-]*\.js)\s+—', head)
    if m: return m.group(1)
    m = re.search(r'parmis-[a-z-]+', head)
    if m: return m.group(0) + '.js'
    return f'script-{a}.js'

manifest = []
for n, (tag, a, b, attrs) in enumerate(blocks):
    body = '\n'.join(lines[a - 1:b])
    name = label(tag, a, b, attrs, body)
    if name is None:
        manifest.append({'order': n, 'file': None, 'lines': [a, b], 'note': 'real data dump, not extracted'})
        continue
    inner = re.sub(rf'^<{tag}[^>]*>', '', body, count=1)
    inner = re.sub(rf'</{tag}>\s*$', '', inner)
    fn = f'{n:02d}-{name}'
    (out / fn).write_text(inner, encoding='utf-8')
    manifest.append({'order': n, 'file': fn, 'lines': [a, b], 'bytes': len(inner.encode('utf-8'))})

meta = {'source': src.name, 'sha256': hashlib.sha256(raw).hexdigest(), 'sanitized': [list(r) for r in _report], 'blocks': manifest}
(out / 'MANIFEST.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
for b in manifest: print(b)
