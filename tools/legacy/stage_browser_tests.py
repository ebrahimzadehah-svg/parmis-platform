"""Copy the browser characterization scenarios and their golden files next to
the synthetic legacy build, with a small runner, so they can be re-checked in
one step from the browser console of that build (?as=owner, a project open):

    (0, eval)(await (await fetch('/_scn/run.js', {cache: 'no-store'})).text())

The runner evaluates each scenario, compares its JSON output with the golden
file (deep comparison) and returns a summary: OK / DIFF / ERROR per scenario.

Usage: python3 -I tools/legacy/stage_browser_tests.py
"""
import json, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'tests' / 'characterization' / 'browser'
DST = ROOT / 'work' / 'synthetic' / '_scn'
(DST / 'golden').mkdir(parents=True, exist_ok=True)
names = []
for js in sorted(SRC.glob('*.js')):
    gold = SRC / 'golden' / (js.stem + '.json')
    if not gold.exists():
        continue
    shutil.copy(js, DST / js.name); shutil.copy(gold, DST / 'golden' / gold.name); names.append(js.stem)
(DST / 'run.js').write_text('''(async () => {
  const names = %s, out = {};
  const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x);
  for (const n of names) {
    try {
      const src = await (await fetch('/_scn/' + n + '.js', { cache: 'no-store' })).text();
      const gold = await (await fetch('/_scn/golden/' + n + '.json', { cache: 'no-store' })).json();
      const got = JSON.parse((0, eval)(src));
      out[n] = canon(got) === canon(gold) ? 'OK' : 'DIFF';
    } catch (e) { out[n] = 'ERROR ' + e.message; }
  }
  return JSON.stringify(out);
})()''' % json.dumps(names), encoding='utf-8')
print('staged:', ', '.join(names))
