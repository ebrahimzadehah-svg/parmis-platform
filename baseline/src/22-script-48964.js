
/* ====================================================================
   مراحل و درصدهای اندازه‌گیری پیشرفت — ویرایش نسخه‌دار
   --------------------------------------------------------------------
   در کنترل پروژه به این جدول‌ها «قواعد اعتبار پیشرفت» (Rules of Credit؛
   در P6 «Steps» وزن‌دار) می‌گویند. تغییرشان از روز ذخیره اعمال می‌شود و
   سابقه دوباره‌نویسی نمی‌شود:
   • هر ذخیره یک نسخه است (تاریخ اعمال، کاربر، توضیح، فهرست قبلی).
   • گزارشِ ثبت‌شده با مراحل و درصدهای نسخه‌ی خودش می‌ماند؛ گزارش تازه
     (حتی با تاریخ قبلی) با مراحل جدید ساخته می‌شود.
   • پیشرفت از روز تغییر با درصدهای جدید سنجیده می‌شود؛ کار تمام‌شده تمام
     می‌ماند و مرحله‌ی حذف‌شده به مرحله‌ی جایگزینی که انتخاب می‌شود می‌رود.
   • مراحل خرید به رویدادهای فرایند خرید وصل‌اند: فقط نام و درصدشان عوض
     می‌شود، تعداد و ترتیبشان نه.
   منطق محاسبه در app.js است (stList، stW، drApply)؛ این ماژول صفحه‌ی
   تنظیمات و نمایش گزارش‌ها با نسخه‌ی خودشان را می‌سازد.
   ==================================================================== */
(function () {
  'use strict';
  if (typeof stList !== 'function' || typeof stvWith !== 'function') return;

  const CUM = { est: 1, cst: 1 };                       /* درصد تجمعی وضعیت؛ بقیه سهم هر مرحله */
  const FIXED = { pst: 1, pst2: 1 };                    /* ساختار ثابت (وصل به فرایند خرید) */
  const MAX = { est: 12, cst: 12, gst: 8, kst: 8, pst: 4, pst2: 4 };
  const NM = { est: 'وضعیت‌های مدارک مهندسی', cst: 'وضعیت‌های مدارک تحویل و QC', gst: 'مراحل مجوزها', kst: 'مراحل بسته‌های ارسال مدارک', pst: 'مراحل خرید تا تأیید کارفرما', pst2: 'مراحل سفارش تا تحویل' };
  /* مراحلی که فرایندهای دیگر با کلیدشان کار می‌کنند: حذف نمی‌شوند */
  const LOCK = { est: { rcv: 'به «آماده‌ی ارسال» در ترانسمیتال‌ها وصل است', ifr: 'ثبت ارسال ترانسمیتال IFR مدرک را به این وضعیت می‌برد', ifc: 'ثبت ارسال ترانسمیتال IFC مدرک را به این وضعیت می‌برد' }, cst: { sub: 'ترانسمیتال‌ها «آماده‌ی ارسال» را از وضعیت پیش از این می‌شناسند' } };
  const today = () => dn2iso(todayDn());
  const num = v => { const n = typeof parseNum === 'function' ? parseNum(String(v)) : +String(v).replace(/[^\d.\-]/g, ''); return isNaN(n) ? NaN : n; };
  const ui = () => S.ui.stv || null;
  const lockOf = (key, k) => (LOCK[key] || {})[k] || '';
  const newKey = rows => { let k; do { k = 'u' + Math.random().toString(36).slice(2, 7); } while (rows.some(r => r.k === k)); return k; };
  const r2 = x => Math.round(x * 100) / 100;

  /* ---------- کنترل درستی ---------- */
  function check(key, rows) {
    const out = { ok: true, msg: [], info: '' };
    const bad = m => { out.ok = false; out.msg.push(m); };
    if (!rows.length) bad('دست‌کم یک مرحله لازم است.');
    if (rows.length > MAX[key]) bad(`حداکثر ${dg(MAX[key])} مرحله.`);
    const names = rows.map(r => String(r.n || '').trim());
    if (names.some(n => !n)) bad('نام همه‌ی مراحل را بنویسید.');
    const dup = names.filter((n, i) => n && names.indexOf(n) !== i); if (dup.length) bad(`نام تکراری: «${esc(dup[0])}».`);
    const W = rows.map(r => num(r.w));
    if (W.some(w => isNaN(w) || w < 0 || w > 100)) bad('درصد هر مرحله باید عددی بین ۰ و ۱۰۰ باشد.');
    else if (CUM[key]) {
      if (W.some((w, i) => i && w <= W[i - 1])) bad('درصدها باید از بالا به پایین بیشتر شوند (هر وضعیت درصد کل مدرک در همان وضعیت است).');
      if (W.length && W[W.length - 1] !== 100) bad('درصد آخرین وضعیت باید ۱۰۰ باشد.');
      if (W.length && W[0] <= 0) bad('درصد اولین وضعیت باید بیشتر از صفر باشد.');
      out.info = W.length ? `از ${dg(W[0])}٪ تا ${dg(W[W.length - 1])}٪` : '';
    } else {
      const s = r2(W.reduce((a, w) => a + w, 0)); out.info = `جمع درصدها: ${dg(s)}٪`;
      if (Math.abs(s - 100) > 0.01) bad(`جمع درصدها باید ۱۰۰ باشد؛ الان ${dg(s)} است.`);
    }
    return out;
  }
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.k === b[i].k && String(x.n).trim() === String(b[i].n).trim() && +x.w === +b[i].w);

  /* ---------- آخرین تغییر هر فهرست ---------- */
  function lastOf(P, key) { const L = stvR(P).L; for (let i = L.length - 1; i >= 0; i--) if (L[i].ch && L[i].ch[key]) return L[i]; return null; }
  const whoOf = e => e.bn || (e.by ? drName(e.by) : '—');

  /* ---------- کارت هر فهرست در تنظیمات ---------- */
  function card(key, title, hint) {
    const P = S.P, U = ui(), adm = drAdmin(), L = P.dr[key] || [], last = lastOf(P, key);
    if (U && U.key === key && adm) return editor(key, title, hint);
    const rule = CUM[key] ? 'عدد هر وضعیت، درصد کل مدرک در همان وضعیت است.' : FIXED[key] ? 'هر مرحله به یک رویداد فرایند خرید وصل است؛ نام و درصدش عوض می‌شود، تعداد و ترتیبش نه.' : 'عدد هر مرحله سهم آن از پیشرفت است؛ جمع ۱۰۰.';
    return `<div class="sheet stv-c"><div class="sh"><h3>${title}</h3>${adm ? `<button class="btn sm" data-act="stv.edit" data-k="${key}">${ic('edit', 13)} ${FIXED[key] ? 'ویرایش نام و درصد' : 'ویرایش مراحل'}</button>` : ''}</div><div class="sb p0">
      <table class="tbl dense"><thead><tr><th style="width:28px">#</th><th>مرحله</th><th style="width:90px">پیشرفت (٪)</th></tr></thead><tbody>${L.map((s, i) => `<tr><td class="num mut3">${dg(i + 1)}</td><td>${esc(s.n)}${lockOf(key, s.k) ? ` <span class="xs mut3" title="${esc(lockOf(key, s.k))}">(پیوسته به ترانسمیتال)</span>` : ''}</td><td class="num">${dg(+s.w || 0)}</td></tr>`).join('')}</tbody></table>
      <p class="hint" style="padding:6px 10px;margin:0">${hint ? hint + ' ' : ''}${rule}${last ? `<br><span class="xs">آخرین تغییر: ${fmtIso(last.d)} — ${esc(whoOf(last))} (نسخه‌ی ${dg(last.v)})</span>` : ''}</p></div></div>`;
  }

  function editor(key, title, hint) {
    const U = ui(), rows = U.rows, c = check(key, rows), fx = !!FIXED[key], n = rows.length;
    const tr = (r, i) => {
      const lk = lockOf(key, r.k);
      const ctl = fx ? '' : `<button class="ib" data-act="stv.mv" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} title="بالاتر" aria-label="بالاتر">▲</button><button class="ib" data-act="stv.mv" data-i="${i}" data-d="1" ${i < n - 1 ? '' : 'disabled'} title="پایین‌تر" aria-label="پایین‌تر">▼</button><button class="ib" data-act="stv.del" data-i="${i}" ${lk || n < 2 ? `disabled title="${esc(lk || 'دست‌کم یک مرحله لازم است')}"` : 'title="حذف"'} aria-label="حذف">${ic('trash', 14)}</button>`;
      return `<tr${r.isNew ? ' class="stv-new"' : ''}><td class="num mut3">${dg(i + 1)}</td><td><input class="cell" value="${esc(r.n)}" data-ch="stv.n" data-i="${i}" data-fid="stvn${i}" placeholder="نام مرحله">${lk ? `<div class="xs mut3">${esc(lk)}؛ حذف‌شدنی نیست</div>` : ''}</td><td><input class="cell numi" value="${esc(typeof r.w === 'number' ? dg(r.w) : String(r.w))}" data-ch="stv.w" data-i="${i}" data-fid="stvw${i}" inputmode="decimal"></td><td class="nw">${ctl}</td></tr>`;
    };
    return `<div class="sheet stv-c stv-ed"><div class="sh"><h3>${title}</h3><span class="chip warn"><i></i>در حال ویرایش</span></div><div class="sb p0">
      <table class="tbl dense"><thead><tr><th style="width:28px">#</th><th>مرحله</th><th style="width:84px">پیشرفت (٪)</th><th style="width:${fx ? 0 : 92}px"></th></tr></thead><tbody>${rows.map(tr).join('')}</tbody></table>
      <div class="stv-bar">${fx ? '' : `<button class="btn sm" data-act="stv.add" ${n >= MAX[key] ? 'disabled' : ''}>${ic('plus', 13)} ${CUM[key] ? 'وضعیت' : 'مرحله'}‌ی جدید</button>`}<span class="xs ${c.ok ? 'ok' : 'mut'}">${c.info}</span></div>
      ${c.ok ? '' : `<div class="stv-err">${c.msg.map(m => `<div>${m}</div>`).join('')}</div>`}
      <div class="stv-bar"><input type="text" class="cell" value="${esc(U.note || '')}" data-ch="stv.note" data-fid="stvnote" placeholder="توضیح تغییر (اختیاری) — مثلاً: طبق دستور کار شماره‌ی …"></div>
      <div class="stv-bar"><button class="btn pri sm" data-act="stv.save" ${c.ok ? '' : 'disabled'}>${ic('check', 13)} ذخیره — از امروز (${fmtIso(today())}) اعمال می‌شود</button><button class="btn sm" data-act="stv.cancel">انصراف</button></div>
      <p class="hint" style="padding:0 10px 8px;margin:0">${hint ? hint + ' ' : ''}گزارش‌های ثبت‌شده با همان مراحل و درصدها می‌مانند و پیشرفت گذشته عوض نمی‌شود؛ از امروز وضعیت فعلی همه‌ی ${key === 'est' || key === 'cst' ? 'مدارک' : 'موارد'} با درصدهای جدید سنجیده می‌شود و گزارش‌های تازه مراحل جدید را نشان می‌دهند. ${CUM[key] ? 'مدرکی که کامل (۱۰۰٪) بوده، کامل می‌ماند.' : 'موردی که همه‌ی مراحلش انجام شده، با مرحله‌ی تازه دوباره ناتمام نمی‌شود.'}</p></div></div>`;
  }
  window.stvCard = card;

  /* ---------- اقدام‌ها ---------- */
  const busy = () => { const U = ui(); return U && U.key ? U : null; };
  ACT['stv.edit'] = async el => {
    if (!drAdm()) return; const key = el.dataset.k, U = busy();
    if (U && U.key !== key && U.dirty && !(await confirmDlg(`تغییرات ذخیره‌نشده‌ی «${NM[U.key]}» کنار گذاشته شود؟`, { ok: 'کنار گذاشتن', danger: true }))) return;
    S.ui.stv = { key, rows: (S.P.dr[key] || []).map(s => ({ k: s.k, n: s.n, w: +s.w || 0 })), note: '', dirty: false }; render();
  };
  ACT['stv.cancel'] = () => { S.ui.stv = null; render(); };
  const edit = fn => { const U = busy(); if (!U || !drAdmin()) return; fn(U); U.dirty = true; render(); };
  CHG['stv.n'] = el => edit(U => { const r = U.rows[+el.dataset.i]; if (r) r.n = String(el.value || '').trim(); });
  CHG['stv.w'] = el => edit(U => { const r = U.rows[+el.dataset.i]; if (r) { const n = num(el.value); r.w = isNaN(n) ? el.value : n; } });
  CHG['stv.note'] = el => { const U = busy(); if (U) U.note = el.value; };
  ACT['stv.mv'] = el => edit(U => { if (FIXED[U.key]) return; const i = +el.dataset.i, j = i + (+el.dataset.d); if (j < 0 || j >= U.rows.length) return; const a = U.rows[i]; U.rows[i] = U.rows[j]; U.rows[j] = a; });
  ACT['stv.del'] = el => edit(U => { if (FIXED[U.key]) return; const i = +el.dataset.i, r = U.rows[i]; if (!r || U.rows.length < 2) return; if (lockOf(U.key, r.k)) return toast(lockOf(U.key, r.k) + '؛ حذف‌شدنی نیست', 'bad'); U.rows.splice(i, 1); });
  ACT['stv.add'] = () => edit(U => {
    if (FIXED[U.key] || U.rows.length >= MAX[U.key]) return; const R = U.rows, k = newKey(R.concat(S.P.dr[U.key] || []));
    if (CUM[U.key] && R.length) { const i = R.length - 1, a = i ? +R[i - 1].w || 0 : 0, b = +R[i].w || 100; R.splice(i, 0, { k, n: 'وضعیت جدید', w: Math.round((a + b) / 2), isNew: 1 }); }
    else R.push({ k, n: 'مرحله‌ی جدید', w: 0, isNew: 1 });
  });

  /* ---------- کجا استفاده شده: مدارک یا مواردی که الان روی مرحله‌ی حذف‌شده‌اند ---------- */
  function usage(P, key, k) {
    const L = P.dr[key] || [], idx = L.findIndex(s => s.k === k); let n = 0;
    if (CUM[key]) { (P.mdr || []).forEach(d => { if (drDocSet(d) !== key) return; const s = S.dr.docSt.get(d.id); if (s && s.stg === k) n++; }); return n; }
    (P.pit || []).forEach(it => { if (drPitSet(it) !== key) return; const ss = (S.dr.pitSt && S.dr.pitSt.get(it.id)) || []; if (!ss[idx]) return; if (L.every((s, j) => ss[j])) return; n++; });
    return n;
  }

  ACT['stv.save'] = async () => {
    const U = busy(); if (!U || !drAdm()) return; const P = S.P, key = U.key, rows = U.rows.map(r => ({ k: r.k, n: String(r.n || '').trim(), w: num(r.w) }));
    const c = check(key, rows); if (!c.ok) return toast(c.msg[0], 'bad');
    const cur = P.dr[key] || []; if (same(cur, rows)) { S.ui.stv = null; render(); return toast('تغییری نبود'); }
    const gone = cur.filter(s => !rows.some(r => r.k === s.k)).filter(s => !(CUM[key] && +s.w >= 100)).map(s => ({ s, n: usage(P, key, s.k) })).filter(x => x.n);
    if (!gone.length) return commitVer(key, rows, U.note, {});
    const nm = CUM[key] ? 'مدرک' : (key === 'gst' ? 'مجوز' : 'مورد');
    const def = s => { if (!CUM[key]) return ''; let b = null; rows.forEach(r => { if (r.w <= +s.w && (!b || r.w > b.w)) b = r; }); return (b || rows[0]).k; };
    modal({ title: 'مرحله‌های حذف‌شده‌ای که الان استفاده می‌شوند', body: `<p class="sm" style="margin-top:0">این مراحل در فهرست جدید نیستند ولی الان ${nm}هایی روی آن‌ها هستند. بگویید از امروز به کدام مرحله‌ی جدید حساب شوند. گزارش‌های قبلی همان‌طور که ثبت شده‌اند می‌مانند.</p>
      ${gone.map(x => `<div class="fld"><label>«${esc(x.s.n)}» (${dg(+x.s.w || 0)}٪) — ${dg(x.n)} ${nm}</label><select data-stvmap="${esc(x.s.k)}"><option value="">${CUM[key] ? '— هیچ‌کدام (درصدش صفر می‌شود) —' : '— هیچ‌کدام (اعتبار این مرحله برداشته می‌شود) —'}</option>${rows.map(r => `<option value="${esc(r.k)}" ${def(x.s) === r.k ? 'selected' : ''}>${esc(r.n)} (${dg(r.w)}٪)</option>`).join('')}</select></div>`).join('')}`,
      foot: `<button class="btn" data-act="modal.close">بازگشت به ویرایش</button><button class="btn pri" data-act="stv.save2">ذخیره</button>` });
  };
  ACT['stv.save2'] = () => {
    const U = busy(); if (!U || !drAdm()) return; const map = {};
    document.querySelectorAll('[data-stvmap]').forEach(el => { if (el.value) map[el.dataset.stvmap] = el.value; });
    closeModal(); commitVer(U.key, U.rows.map(r => ({ k: r.k, n: String(r.n || '').trim(), w: num(r.w) })), U.note, map);
  };

  /* نگاشت دستی مراحل به فعالیت‌ها (it.m با شماره‌ی ستون) با فهرست جدید هماهنگ می‌شود */
  function remapItems(P, key, prev, next, map) {
    (P.pit || []).forEach(it => {
      if (!it.m || typeof it.m !== 'object' || drPitSet(it) !== key) return;
      const byKey = new Map(); Object.entries(it.m).forEach(([tid, ks]) => (ks || []).forEach(i => { const s = prev[i]; if (s) byKey.set(s.k, tid); }));
      Object.keys(map || {}).forEach(k => { if (byKey.has(k) && !byKey.has(map[k])) byKey.set(map[k], byKey.get(k)); });
      const m = {}; let lastT = null;
      next.forEach((s, j) => { const t = byKey.get(s.k) || lastT || Object.keys(it.m)[0]; if (!t) return; (m[t] = m[t] || []).push(j); lastT = t; });
      it.m = m;
    });
  }

  function commitVer(key, rows, note, map) {
    const P = S.P; if (!P.dr.stv || !Array.isArray(P.dr.stv.L)) P.dr.stv = { n: 0, L: [] };
    const sv = P.dr.stv, prev = (P.dr[key] || []).map(s => ({ k: s.k, n: s.n, w: +s.w || 0 })), next = rows.map(r => ({ k: r.k, n: r.n, w: +r.w }));
    const v = (+sv.n || 0) + 1, ch = {}; ch[key] = { prev }; if (map && Object.keys(map).length) ch[key].map = map;
    sv.L.push({ v, at: Date.now(), d: today(), by: S.db.uid || '', bn: S.me && S.me.name ? S.me.name : (S.db.uid ? drName(S.db.uid) : ''), note: String(note || '').trim(), ch });
    sv.n = v; P.dr[key] = next;
    try { remapItems(P, key, prev, next, map); } catch (e) { errLog(e, 'stv1'); }
    try { upgradeOpen(); } catch (e) { errLog(e, 'stv2'); }
    S.ui.stv = null; commit();
    toast(`«${NM[key]}» ذخیره شد (نسخه‌ی ${dg(v)})؛ از امروز اعمال می‌شود`, 'ok');
  }

  /* ---------- گزارش‌ها با نسخه‌ی خودشان ---------- */
  const verOf = r => (r ? (+r.sv || 0) : null);
  const _ed = window.drEditor;
  if (typeof _ed === 'function') window.drEditor = function () {
    const E = S.drE, v = E && E.doc ? verOf(E.doc) : null, args = arguments, self = this, cur = stvCur(S.P);
    let h = stvWith(S.P, v, () => _ed.apply(self, args));
    try { if (v != null && v < cur && h.indexOf('stv-old') < 0) { const L = stvR(S.P).L.filter(e => e.v > v), d = L.length ? L[0].d : ''; h = `<div class="banner mb12 stv-old">${ic('info', 16)}<div>این گزارش با مراحل و درصدهای پیش از تغییر ${d ? fmtIso(d) : ''} ثبت شده و همان‌طور نمایش داده می‌شود.</div></div>` + h; } } catch (e) { }
    return h;
  };
  const _rh = window.drRepHtml;
  if (typeof _rh === 'function') window.drRepHtml = function (r) { const args = arguments, self = this; return stvWith(S.P, verOf(r), () => _rh.apply(self, args)); };
  /* گزارش تازه با نسخه‌ی جاری ساخته می‌شود */
  const _nd = window.drNewDoc;
  if (typeof _nd === 'function') window.drNewDoc = function () { const r = _nd.apply(this, arguments); try { if (r && S.P) r.sv = stvCur(S.P); } catch (e) { } return r; };
  /* پیش‌نویسی که هرگز ارسال نشده، با باز شدن به نسخه‌ی جاری درمی‌آید */
  function upgradeDoc(d) {
    const P = S.P, cur = stvCur(P), v = +d.sv || 0; if (v >= cur || d.sentAt || +d.rev > 0) return false;
    /* مرحله‌ای که از آن نسخه به بعد حذف و به مرحله‌ی دیگری نگاشته شده، به همان جایگزین می‌رود */
    const follow = (sets, k) => { stvR(P).L.forEach(x => { if (x.v <= v || !x.ch) return; sets.forEach(set => { const m = x.ch[set] && x.ch[set].map; if (m && m[k]) k = m[k]; }); }); return k; };
    (d.pk || []).forEach(e => { const it = drPitOf(P, e); if (!it) return; const keys = drPkKeys(P, { sv: v }, e, it), G = drPitLists(P, it), sets = drPitSets(it), s = [], sk = [];
      keys.forEach(k0 => { const k = G.some(g => g.s.some(x => x.k === k0)) ? k0 : follow(sets, k0); G.forEach(g => { const j = g.s.findIndex(x => x.k === k); if (j >= 0 && !sk.includes(k)) { s.push(g.o + j); sk.push(k); } }); }); e.s = s.sort((a, b) => a - b); e.sk = sk; });
    (d.dk || []).forEach(e => { const doc = drDocOf(e.d), set = doc ? drDocSet(doc) : 'est', L = P.dr[set] || []; if (!e.stg || L.some(s => s.k === e.stg)) return;
      let k = e.stg; stvR(P).L.forEach(x => { if (x.v > v && x.ch && x.ch[set] && x.ch[set].map && x.ch[set].map[k]) k = x.ch[set].map[k]; }); if (L.some(s => s.k === k)) e.stg = k; });
    d.sv = cur; return true;
  }
  function upgradeOpen() { const E = S.drE; if (E && E.doc && !E.ro && upgradeDoc(E.doc)) E.dirty = true; }
  const _op = window.drOpen;
  if (typeof _op === 'function') window.drOpen = function () { const out = _op.apply(this, arguments); try { const E = S.drE; if (E && E.doc && !E.ro) upgradeDoc(E.doc); } catch (e) { errLog(e, 'stv4'); } return out; };
  /* تیک مراحل: کلید مرحله هم کنار شماره‌ی ستون نگه داشته می‌شود */
  const syncSk = k => { const E = S.drE; if (!E || !E.doc) return; const e = (E.doc.pk || [])[k]; if (!e) return; const it = drPitOf(S.P, e); if (!it) { delete e.sk; return; } e.sk = drPkKeys(S.P, { sv: +E.doc.sv || 0 }, { s: e.s || [] }, it); };
  ['dr.pk', 'dr.pki'].forEach(a => { const h0 = CHG[a]; if (typeof h0 === 'function') CHG[a] = function (el) { const out = h0.apply(this, arguments); try { syncSk(+el.dataset.k); } catch (e) { errLog(e, 'stv5'); } return out; }; });
  /* هیچ ذخیره‌ای در حالتِ نمایش نسخه‌ی قدیمی انجام نشود */
  ['commit', 'touch'].forEach(f => { const f0 = window[f]; if (typeof f0 === 'function') window[f] = function () { stvRestore(); return f0.apply(this, arguments); }; });

  /* ---------- سابقه‌ی تغییرات در صفحه‌ی تنظیمات ---------- */
  function diff(prev, next, map) {
    const out = [], P0 = new Map(prev.map(s => [s.k, s])), N0 = new Map(next.map(s => [s.k, s]));
    next.forEach(s => { if (!P0.has(s.k)) out.push(`افزوده: «${esc(s.n)}» (${dg(s.w)}٪)`); });
    prev.forEach(s => { if (!N0.has(s.k)) out.push(`حذف: «${esc(s.n)}»${map && map[s.k] && N0.has(map[s.k]) ? ` ← به «${esc(N0.get(map[s.k]).n)}»` : ''}`); });
    next.forEach(s => { const o = P0.get(s.k); if (!o) return; if (String(o.n) !== String(s.n)) out.push(`نام: «${esc(o.n)}» ← «${esc(s.n)}»`); if (+o.w !== +s.w) out.push(`«${esc(s.n)}»: ${dg(+o.w)}٪ ← ${dg(+s.w)}٪`); });
    const a = prev.filter(s => N0.has(s.k)).map(s => s.k).join(), b = next.filter(s => P0.has(s.k)).map(s => s.k).join(); if (a !== b) out.push('ترتیب مراحل عوض شد');
    return out;
  }
  function history(P) {
    const L = stvR(P).L; if (!L.length) return '';
    const rows = L.slice().reverse().map(e => Object.keys(e.ch || {}).map(key => { const d = diff(e.ch[key].prev || [], stList(P, key, e.v), e.ch[key].map); return `<tr><td class="num">${dg(e.v)}</td><td class="nw">${fmtIso(e.d)}</td><td class="sm">${esc(whoOf(e))}</td><td class="sm">${esc(NM[key] || key)}</td><td class="sm">${d.join('<br>') || '—'}</td><td class="sm">${esc(e.note || '')}</td></tr>`; }).join('')).join('');
    return `<details class="sheet mb12 stv-h"><summary class="sh" style="cursor:pointer"><h3>سابقه‌ی تغییر مراحل و درصدها (${dg(L.length)} نسخه)</h3></summary><div class="sb p0"><div class="twrap free"><table class="tbl dense"><thead><tr><th style="width:50px">نسخه</th><th style="width:96px">اعمال از</th><th style="width:140px">کاربر</th><th style="width:180px">فهرست</th><th>تغییرات</th><th style="width:200px">توضیح</th></tr></thead><tbody>${rows}</tbody></table></div><p class="hint" style="padding:6px 10px;margin:0">هر گزارش با مراحل نسخه‌ای که با آن ثبت شده نمایش داده می‌شود؛ پیشرفت هر روز با نسخه‌ای سنجیده می‌شود که آن روز برقرار بوده است.</p></div></details>`;
  }
  const _cfg = window.drCfg;
  if (typeof _cfg === 'function') window.drCfg = function () {
    let h = _cfg.apply(this, arguments);
    try { const P = S.P; if (!P || !drAdmin()) return h; const x = history(P); if (!x) return h; const mk = '<div class="sheet"><div class="sh"><h3>فاز و دیسیپلین فعالیت‌ها</h3>', i = h.indexOf(mk); return i < 0 ? h + x : h.slice(0, i) + x + h.slice(i); } catch (e) { errLog(e, 'stv6'); return h; }
  };

  /* ---------- ظاهر ---------- */
  const css = document.createElement('style');
  css.textContent = '.stv-ed{outline:2px solid var(--pri);outline-offset:-1px}.stv-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px}.stv-bar input.cell{flex:1;min-width:200px;border:1px solid var(--bd);border-radius:6px;padding:4px 8px}.stv-err{margin:0 10px;padding:6px 10px;border-radius:6px;background:var(--bad-bg,#fdecec);color:var(--bad,#b42318);font-size:12px}.stv-new td{background:var(--ok-bg,#eefaf1)}.stv-ed td input.cell{border:1px solid var(--bd);border-radius:6px;padding:3px 6px;background:var(--bg,#fff)}.stv-ed td .ib[disabled]{opacity:.35;cursor:not-allowed}.stv-h summary{list-style:none}.stv-h summary::-webkit-details-marker{display:none}';
  document.head.appendChild(css);
})();

