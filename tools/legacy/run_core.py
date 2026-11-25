"""Characterization ("golden master") tests for the legacy calculation core.

Runs the UNMODIFIED legacy code (baseline/src/07-app.js, lines 1..CORE_END =
core.js: dates, calendars, CPM, weights, progress, earned value) in macOS's
built-in JavaScript runtime (JavaScriptCore), feeds it fictional inputs, and
records the outputs. The recorded input/output pairs are the contract the new
implementation must reproduce (ADR-002, Business Logic Preservation track).

Usage:
  python3 -I tools/legacy/run_core.py            # compare with golden files
  python3 -I tools/legacy/run_core.py --update   # (re)write golden files

Each scenario in tests/characterization/scenarios/*.js defines a global
function `scenario()` returning a JSON-serialisable object {inputs, outputs}.
"""
import json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CORE_SRC = ROOT / 'baseline' / 'src' / '07-app.js'
CORE_END = 556          # last line of core.js inside 07-app.js (store.js banner starts at 557)
SCEN = ROOT / 'tests' / 'characterization' / 'scenarios'
GOLD = ROOT / 'tests' / 'characterization' / 'golden'
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'

# The core only touches these globals at load time; they are inert stand-ins.
PRELUDE = r'''
var console = (typeof console !== 'undefined' && console.log) ? console : { log: function () {}, warn: function () {} };
if (!console.warn) console.warn = function () {};
var document = { addEventListener: function () {} };
var renderNow = function () {};
var VIEWS = {};
var S = {};
'''

POSTLUDE = r'''
;(function () {
  function norm(v) {
    if (v === undefined) return null;
    if (typeof v === 'number') { if (v === Infinity) return '+Infinity'; if (v === -Infinity) return '-Infinity'; if (v !== v) return 'NaN'; return v; }
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Map) { var o = {}; v.forEach(function (x, k) { o[String(k)] = norm(x); }); return o; }
    if (v instanceof Set) { return Array.from(v).map(norm); }
    if (ArrayBuffer.isView(v)) return Array.from(v);
    if (Array.isArray(v)) return v.map(norm);
    var out = {}; Object.keys(v).forEach(function (k) { if (typeof v[k] !== 'function') out[k] = norm(v[k]); }); return out;
  }
  print(JSON.stringify(norm(scenario())));
})();
'''


def run(scenario_path):
    core = '\n'.join(CORE_SRC.read_text(encoding='utf-8').split('\n')[:CORE_END])
    code = PRELUDE + core + '\n' + scenario_path.read_text(encoding='utf-8') + POSTLUDE
    with tempfile.NamedTemporaryFile('w', suffix='.js', encoding='utf-8', delete=False) as f:
        f.write(code); tmp = f.name
    try:
        r = subprocess.run([JSC, tmp], capture_output=True, text=True, timeout=120)
    finally:
        Path(tmp).unlink(missing_ok=True)
    if r.returncode != 0 or not r.stdout.strip():
        raise RuntimeError(f'{scenario_path.name}: jsc failed\n{r.stdout[-800:]}\n{r.stderr[-800:]}')
    return json.loads(r.stdout.strip().split('\n')[-1])


def main():
    update = '--update' in sys.argv
    GOLD.mkdir(parents=True, exist_ok=True)
    failed = 0
    for sc in sorted(SCEN.glob('*.js')):
        got = run(sc)
        gold = GOLD / (sc.stem + '.json')
        text = json.dumps(got, ensure_ascii=False, indent=1, sort_keys=True) + '\n'
        if update or not gold.exists():
            gold.write_text(text, encoding='utf-8'); print(f'WROTE  {gold.relative_to(ROOT)}')
        elif gold.read_text(encoding='utf-8') == text:
            print(f'OK     {sc.name}')
        else:
            failed += 1; print(f'DIFF   {sc.name}  (legacy output no longer matches {gold.relative_to(ROOT)})')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
