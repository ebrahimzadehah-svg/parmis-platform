
/* ====================================================================
   parmis-letter-wrap.js — «وارپ» کادر امضا/مهر و رونوشت در نامه
   مثل قابلیت Text Wrapping در ورد: کادر امضا و مهر (و رونوشت) از جریان
   متن بیرون می‌آید، روی متن می‌نشیند، با کشیدن هر جای صفحه می‌رود و
   حاشیه‌ی کادر متن و تصمیم صفحه‌بندی برنامه جلوی آن را نمی‌گیرد.
   همچنین می‌توان گفت روی کدام صفحه چاپ شود (مثلاً صفحه‌ی ۱، نه آخر).
   ------------------------------------------------------------------
   کلیدها در l.lay.wrp (هر نامه) و S.ltr.cfg.wrp (پیش‌فرض دبیرخانه):
     m   : 'flow' | 'wrap'        حالت کادر امضا
     x,y : میلی‌متر از لبه‌ی راست / بالای صفحه
     p   : شماره‌ی صفحه (خالی = آخرین صفحه‌ی نامه)
     w   : عرض کادر امضا (mm)
     ccp : شماره‌ی صفحه‌ی رونوشت وقتی «جای دلخواه» است (خالی = آخرین صفحه)
   این فایل بعد از fix.js بار می‌شود تا قلاب‌هایش بیرونی‌ترین باشند.
   ==================================================================== */
'use strict';
(function () {
  if (typeof ltBlocks !== 'function' || typeof ltPageShell !== 'function') return;

  const LTW_D = { m: 'flow', x: 20, y: 212, p: '', w: 72, ccp: '' };
  const nOf = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
  const r1 = v => Math.round(v * 2) / 2;

  /* ---------- تنظیمات ---------- */
  {
    const L0 = ltLayCfg;
    ltLayCfg = function (l) {
      const C = L0.apply(this, arguments);
      try {
        const y = (l && l.lay && l.lay.wrp) || {};
        C.wrp = Object.assign({}, C.wrp);
        Object.keys(LTW_D).forEach(k => { if (y[k] !== undefined && y[k] !== '') C.wrp[k] = y[k]; });
      } catch (e) { errLog(e, 'ltw0'); }
      return C;
    };
  }
  function ltwOf(l) {
    let C = null;
    try { C = ltLayCfg(l); } catch (e) { C = null; }
    if (!C) { try { C = ltCfg(); } catch (e) { C = {}; } }
    return Object.assign({}, LTW_D, (C && C.wrp) || {});
  }
  const ltwOn = l => ltwOf(l).m === 'wrap';
  /* صفحه‌ی هدف: خالی یا ۰ = آخرین صفحه‌ی نامه؛ بیشتر از تعداد صفحه‌ها = آخرین */
  const pgOf = (v, n) => { const k = parseInt(v, 10); return !isFinite(k) || k < 1 ? (n || 1) - 1 : Math.min(k, n || 1) - 1; };

  /* ---------- کادر امضا از جریان متن بیرون می‌آید ---------- */
  const SGH = Object.create(null);
  {
    const b0 = ltBlocks;
    ltBlocks = function (l) {
      const R = b0.apply(this, arguments);
      try {
        const key = (l && l.id) || '_';
        delete SGH[key];
        if (!ltwOn(l) || !R || !Array.isArray(R.B)) return R;
        const i = R.B.findIndex(b => b && b.h && /<div class="sg"/.test(b.h));
        if (i < 0) return R;
        /* همان بلوک، بدون جای‌دهی نسبی قدیمی (sg.x / sg.y) */
        SGH[key] = String(R.B[i].h).replace(/(<div class="sg"(?: data-c="1")?)\s+style="[^"]*"/, '$1');
        R.B.splice(i, 1);
      } catch (e) { errLog(e, 'ltw1'); }
      return R;
    };
  }

  /* ---------- چاپ کادرهای شناور روی صفحه‌ی انتخاب‌شده ---------- */
  {
    const s0 = ltPageShell;
    ltPageShell = function (l, k, n) {
      let h = s0.apply(this, arguments);
      try {
        const W = ltwOf(l), K = +k || 0, N = Math.max(1, +n || 1);
        const add = [];
        /* امضا و مهر */
        if (W.m === 'wrap') {
          const sg = SGH[(l && l.id) || '_'];
          if (sg && K === pgOf(W.p, N)) {
            add.push(`<div class="ltw-sg" style="right:${nOf(W.x, 20)}mm;top:${nOf(W.y, 212)}mm;width:${nOf(W.w, 72)}mm">${sg}</div>`);
          }
        }
        /* رونوشت: جابه‌جایی به صفحه‌ی دلخواه (ltfmt آن را روی آخرین صفحه گذاشته است) */
        let cc = '';
        try { cc = (typeof ltfCcHtml === 'function' && String(ltfOf(l).cc) === 'abs') ? ltfCcHtml(l) : ''; } catch (e) { cc = ''; }
        if (cc) {
          const want = pgOf(W.ccp, N);
          if (want !== N - 1) {
            if (h.indexOf(cc) >= 0) h = h.split(cc).join('');
            if (K === want) add.push(cc);
          }
        }
        if (add.length && /<\/div>\s*$/.test(h)) h = h.replace(/<\/div>(\s*)$/, add.join('') + '</div>$1');
      } catch (e) { errLog(e, 'ltw2'); }
      return h;
    };
  }

  /* ---------- کشیدن کادر شناور در پیش‌نمایش ---------- */
  function ltwDrag(box, mode) {
    if (mode === 'cfg' ? !ltAdm() : !S.ui.ltr.ed) return;
    box.querySelectorAll('.ltw-sg').forEach(el => {
      const sg = el.querySelector('.sg');
      if (sg) { sg.dataset.sgd = 1; sg.dataset.ccd = 1; }      /* قلاب‌های قدیمی روی این کادر بسته نشود */
      if (el.dataset.ltwd) return; el.dataset.ltwd = 1;
      const lp = el.closest('.lp'); if (!lp) return;
      const s = lp.getBoundingClientRect().width / (210 * LTD_PX) || 1, mm = px => px / (s * LTD_PX);
      el.classList.add('ltw-on'); el.title = 'کادر امضا و مهر را هر جای صفحه که می‌خواهید بکشید — روی متن هم می‌نشیند';
      const gp = document.createElement('span'); gp.className = 'ltw-grip'; gp.textContent = '✥'; el.appendChild(gp);
      el.addEventListener('pointerdown', ev => {
        if (ev.button !== 0) return;
        const t = ev.target; if (t && t.closest && t.closest('[contenteditable="true"]') && t !== gp) return;
        ev.preventDefault(); ev.stopPropagation();
        const x0 = parseFloat(el.style.right) || 0, y0 = parseFloat(el.style.top) || 0, cx = ev.clientX, cy = ev.clientY;
        let dx = 0, dy = 0; el.classList.add('ltw-drag');
        const mv = e => {
          dx = mm(e.clientX - cx); dy = mm(e.clientY - cy);
          el.style.right = Math.max(-10, Math.min(200, x0 - dx)) + 'mm';
          el.style.top = Math.max(-10, Math.min(292, y0 + dy)) + 'mm';
        };
        const up = () => {
          window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); el.classList.remove('ltw-drag');
          if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) return;
          ltdSave(mode, { 'wrp.m': 'wrap', 'wrp.x': r1(parseFloat(el.style.right) || 0), 'wrp.y': r1(parseFloat(el.style.top) || 0) });
        };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      });
    });
  }
  { const a0 = ltdAttach; ltdAttach = function (box) { try { ltwDrag(box, arguments[1]); } catch (e) { errLog(e, 'ltw3'); } return a0.apply(this, arguments); }; }

  /* ---------- فرم تنظیم ---------- */
  const PG_OPT = n => [['', 'آخرین صفحه']].concat([1, 2, 3, 4, 5, 6].map(i => [String(i), 'صفحه‌ی ' + dg(i)]));
  function ltwFields(mode, l) {
    const D = Object.assign({}, LTW_D, ((ltCfg() || {}).wrp) || {});
    const y = (mode === 'cfg' ? (ltCfg() || {}).wrp : ((l && l.lay) || {}).wrp) || {};
    const ch = mode === 'cfg' ? 'ltw.c' : 'ltw.l', vOf = k => y[k] === undefined || y[k] === '' ? '' : y[k];
    const F = Object.assign({}, D, y);
    const num = (f, lab, hint) => fld(lab, `<input type="text" class="numi" inputmode="decimal" value="${vOf(f) === '' ? '' : dg(vOf(f))}" placeholder="${dg(D[f])}" data-ch="${ch}" data-f="${f}">`, hint);
    const sel = (f, lab, O, hint) => {
      const cur = String(vOf(f)), dl = (O.find(o => o[0] === String(D[f])) || O[0])[1];
      return fld(lab, `<select data-ch="${ch}" data-f="${f}">${(mode === 'cfg' ? [] : [['', `پیش‌فرض (${dl})`]]).concat(O).map(([k, t]) => `<option value="${k}" ${cur === String(k) || (mode === 'cfg' && cur === '' && String(D[f]) === String(k)) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`, hint);
    };
    const M_OPT = [['flow', 'در جریان متن (معمولی)'], ['wrap', 'شناور روی متن']];
    const on = F.m === 'wrap';
    let ccp = '';
    try { ccp = String(ltfOf(l || null).cc) === 'abs' ? sel('ccp', 'صفحه‌ی چاپ رونوشت', PG_OPT()) : ''; } catch (e) { ccp = ''; }
    return `<div class="grid g4 mt8">${sel('m', 'کادر امضا و مهر', M_OPT)}${on ? num('x', 'فاصله از راست (mm)') + num('y', 'فاصله از بالا (mm)') + sel('p', 'صفحه‌ی چاپ کادر امضا', PG_OPT()) : ''}</div>
      ${on || ccp ? `<div class="grid g4 mt8">${on ? num('w', 'عرض کادر (mm)') : ''}${ccp}</div>` : ''}
      ${on ? '<p class="hint mt4">در حالت شناور، کادر امضا و مهر از جریان متن بیرون می‌آید: روی متن می‌نشیند، به حاشیه‌ی کادر متن کاری ندارد و صفحه‌بندی برنامه آن را به صفحه‌ی بعد نمی‌برد. جایش را در پیش‌نمایش با کشیدن تعیین کنید.</p>' : ''}
      ${Object.keys(y).length ? `<div class="mt4"><button class="btn sm" data-act="${mode === 'cfg' ? 'ltw.rc' : 'ltw.r'}">${mode === 'cfg' ? 'بازگشت به مقادیر کارخانه' : 'بازگشت به تنظیمات دبیرخانه'}</button></div>` : ''}`;
  }
  function ltwSet(mode, f, v) {
    const NUM = { x: [-10, 200], y: [-10, 292], w: [20, 190] };
    if (NUM[f] && v !== '') { const n = drNum(v); if (n === '' || isNaN(n) || n < NUM[f][0] || n > NUM[f][1]) { toast('عدد نامعتبر', 'bad'); return render(); } v = n; }
    if (mode === 'cfg') {
      if (!ltCG()) return; const C = ltCfg(); C.wrp = Object.assign({}, C.wrp);
      if (v === '') delete C.wrp[f]; else C.wrp[f] = v;
      if (!Object.keys(C.wrp).length) delete C.wrp;
      S.ltr.cfg = C; ltCSave(); return;
    }
    const l = S.ui.ltr.ed; if (!l) return; const y = Object.assign({}, l.lay); y.wrp = Object.assign({}, y.wrp);
    if (v === '') delete y.wrp[f]; else y.wrp[f] = v;
    if (!Object.keys(y.wrp).length) delete y.wrp;
    if (Object.keys(y).length) l.lay = y; else delete l.lay;
    render(); clearTimeout(ltPreview.t); ltPreview.t = setTimeout(ltPreview, 120);
  }
  CHG['ltw.c'] = el => ltwSet('cfg', el.dataset.f, String(el.value == null ? '' : el.value).trim());
  CHG['ltw.l'] = el => ltwSet('ed', el.dataset.f, String(el.value == null ? '' : el.value).trim());
  ACT['ltw.r'] = () => { const l = S.ui.ltr.ed; if (!l || !l.lay || !l.lay.wrp) return; const y = Object.assign({}, l.lay); delete y.wrp; if (Object.keys(y).length) l.lay = y; else delete l.lay; render(); clearTimeout(ltPreview.t); ltPreview.t = setTimeout(ltPreview, 120); };
  ACT['ltw.rc'] = () => { if (!ltCG()) return; const C = ltCfg(); delete C.wrp; S.ltr.cfg = C; ltCSave(); };

  {
    const e0 = ltEditor;
    ltEditor = function () {
      let h = e0.apply(this, arguments); const l = S.ui.ltr.ed; if (!l || l.kind === 'in') return h;
      try {
        const k = h.indexOf('<p class="hint">خانه‌ی خالی یعنی');
        const blk = `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:6px"><b class="sm">جای امضا و مهر (وارپ — مثل ورد)</b></div>${ltwFields('ed', l)}`;
        if (k > 0) h = h.slice(0, k) + blk + h.slice(k);
      } catch (e) { errLog(e, 'ltw6'); }
      return h;
    };
  }
  {
    const v0 = ltCfgView;
    ltCfgView = function () {
      let h = v0.apply(this, arguments); if (!ltAdm()) return h;
      try {
        const a = '  </div><div><div class="row gap4 mb8">';
        const blk = `<div class="sheet mb12"><div class="sh"><h3>جای امضا و مهر: شناور روی متن (وارپ)</h3></div><div class="sb">${ltwFields('cfg')}<p class="hint mt8">این پیش‌فرض همه‌ی نامه‌هاست؛ هر نامه در «قالب چاپ این نامه» می‌تواند مقدار خودش را داشته باشد.</p></div></div>\n`;
        if (h.indexOf(a) > 0) h = h.replace(a, blk + a);
      } catch (e) { errLog(e, 'ltw7'); }
      return h;
    };
  }

  const st = document.createElement('style');
  st.textContent = `.lp .ltw-sg{position:absolute;z-index:4}
.lp .ltw-sg .sg{width:100%!important;margin:0!important;position:relative}
.lp .ltw-sg .sg .cl{margin-bottom:0}
.ltd-on .lp .ltw-sg.ltw-on{cursor:move;outline:1px dashed rgba(22,163,74,.7);outline-offset:1.5mm;border-radius:1mm}
.ltd-on .lp .ltw-sg.ltw-drag{background:rgba(22,163,74,.07)}
.ltw-grip{position:absolute;top:-1.5mm;left:-7.5mm;width:5.5mm;height:5.5mm;line-height:5.5mm;text-align:center;font-size:3.6mm;border-radius:1.4mm;background:#16a34a;color:#fff;cursor:move;user-select:none}
#printRoot .ltw-grip{display:none!important}
@media print{.ltw-grip{display:none!important}}`;
  document.head.appendChild(st);
})();

