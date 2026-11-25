
/* ====================================================================
   برنامه‌ی مبنا و بازنگری‌ها — روال P6 و کنترل پروژه
   --------------------------------------------------------------------
   برنامه‌ی مبنا (Baseline) نسخه‌ی تأییدشده‌ی برنامه است و پیشرفت برنامه‌ای،
   انحراف‌ها و تأخیرها با آن سنجیده می‌شود. تا امروز مبنا با یک دکمه (یا
   خودکار هنگام اصلاح موتور زمان‌بندی، و هنگام اعمال هر تغییر تأییدشده)
   ثبت می‌شد. از این پس، مثل روال P6 و قراردادها:

   ۱. برنامه با فرم «ارسال برنامه‌ی زمان‌بندی به کارفرما» (شماره، تأیید
      داخلی، ثبت ارسال، نامه‌ی همراه) رسماً ارسال می‌شود. همان برنامه‌ای
      که فرستاده شده در خود سند ثابت می‌ماند.
   ۲. پاسخ کارفرما ثبت می‌شود: کد ۱ و ۲ تأیید، کد ۳ اصلاح و ارسال مجدد.
      اگر قرارداد نبودِ پاسخ در مهلت بررسی را پذیرش حساب می‌کند (مثل
      FIDIC 2017 بند 8.3)، با ذکر بند قرارداد «پذیرش ضمنی» هم ثبت می‌شود.
   ۳. برنامه‌ی تأییدشده به‌عنوان مبنا ثبت می‌شود: برنامه‌ی پایه Rev.0 و
      هر بازنگری Rev.1، Rev.2، … (معادل Maintain/Assign Baselines در P6).
   ۴. بعد از آن هر تغییر در برنامه (فعالیت، مدت، رابطه، قید، تقویم) ثبت
      می‌شود و برنامه با «بازنگری» و دلیل و مستند (دستور تغییر، رویداد
      تأخیر، شرح) دوباره ارسال و تأیید می‌شود. «به‌روزرسانی دوره‌ای»
      (Update) پیشرفت را گزارش می‌کند و مبنا را عوض نمی‌کند.

   برنامه‌ی پایه بدون پیشرفت و با تاریخ داده‌ی آغاز پروژه ثبت می‌شود؛
   بازنگری، مثل کپی پروژه در P6، برنامه‌ی به‌روزشده تا تاریخ داده است:
   کارهای انجام‌شده با تاریخ واقعی و باقی‌مانده طبق برنامه‌ی بازنگری‌شده.

   مبنایی که سامانه آبان ۱۴۰۵ خودکار ساخته بود (هنوز برنامه‌ای تأیید نشده
   بود) بایگانی می‌شود و از همین صفحه برگشت‌پذیر است.
   ==================================================================== */
(function () {
  'use strict';
  if (typeof FM_T !== 'object' || typeof ACT !== 'object' || typeof VIEWS !== 'object' || !VIEWS.chg) return;

  const TP = 'sp';
  const KIND = { base: 'برنامه‌ی پایه (Baseline) — برای تأیید', rev: 'بازنگری برنامه (Revision) — برای تأیید', upd: 'به‌روزرسانی دوره‌ای (Update) — برای اطلاع' };
  const KIND_S = { base: 'برنامه‌ی پایه', rev: 'بازنگری', upd: 'به‌روزرسانی' };
  const LV_OPTS = ['تا سطح ۲ WBS', 'تا سطح ۳ WBS', 'تا سطح ۴ WBS', 'همه‌ی فعالیت‌ها'];
  const WHY = [['vo', 'دستور تغییر / تغییر کار تأییدشده'], ['eot', 'تمدید مدت تأییدشده (EOT)'], ['dly', 'تأخیر مجاز (کارفرما، قوه‌ی قاهره)'], ['seq', 'بازآرایی منطق و توالی کار'], ['rec', 'برنامه‌ی جبرانی (Recovery)'], ['fix', 'اصلاح خطا یا تکمیل جزئیات'], ['oth', 'سایر']];
  const WHY_L = Object.fromEntries(WHY);
  FM_T[TP] = {
    n: 'ارسال برنامه‌ی زمان‌بندی به کارفرما', g: 'cli', c: 'SP', due: 21, emp: 'resp', req: ['kind'],
    sig: [['pc', 'تهیه‌کننده (کنترل پروژه)'], ['pm', 'مدیر پروژه']],
    f: [['to', 't', 'گیرنده'], ['kind', 's', 'نوع ارسال', Object.values(KIND)], ['lv', 's', 'جزئیات جدول برنامه در سند', LV_OPTS], ['nar', 'a', 'شرح برنامه و دلایل تغییرات (Narrative)']]
  };

  const safe = (fn, d) => { try { return fn(); } catch (e) { try { errLog(e, 'bl2'); } catch (x) { /* ثبت خطا */ } return d; } };
  const isSp = f => !!f && f.tp === TP;
  const kindOf = f => { const v = ((f && f.f) || {}).kind || ''; return Object.keys(KIND).find(k => KIND[k] === v) || ((f && f.sp) || {}).kind || 'base'; };
  const lvOf = f => { const v = ((f && f.f) || {}).lv || LV_OPTS[1], i = LV_OPTS.indexOf(v); return i < 0 ? 3 : i === 3 ? 99 : i + 2; };
  const blGet = () => S.P && S.P.baseline && S.P.baseline.t ? S.P.baseline : null;
  const bls = () => (S.P.bls = S.P.bls || []);
  const adm = () => !isRO() && chgAdm();
  const revL = r => 'Rev.' + dg(r || 0);
  const ltr = s => '<span style="direction:ltr;unicode-bidi:isolate;display:inline-block">' + esc(s) + '</span>';
  const finOf = t => { let m = -Infinity; for (const k in t) if (t[k][1] > m) m = t[k][1]; return isFinite(m) ? m : null; };
  const stOf = t => { let m = Infinity; for (const k in t) if (t[k][0] < m) m = t[k][0]; return isFinite(m) ? m : null; };
  const dd2 = v => v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + dg(Math.abs(v));

  /* ---------- امضای ساختار برنامه: هر چه زمان‌بندی را عوض می‌کند، نه پیشرفت ---------- */
  const h36 = str => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
  const prS = t => (t.pr || []).map(p => p.id + ':' + (p.t || 'FS') + ':' + (+p.lag || 0)).sort().join(',');
  const sigS = (t, sum) => sum ? ['S', t.name || '', t.lvl | 0].join('\u0001') : [t.name || '', t.lvl | 0, t.ms ? 0 : (+t.d || 0), t.ms ? 'M' + (t.mk || '') : '', t.cs || '', t.ct || '', t.cal || '', prS(t)].join('\u0001');
  const gSig = P => h36([P.info.start || '', P.info.cal || 'all', (P.info.holidays || []).slice().sort().join(','), P.info.mfb || '', JSON.stringify((P.cals || []).map(c => [c.id, c.mode, (c.hol || []).slice().sort()]))].join('|'));
  let SG = { k: null };
  function curSigs() {
    const P = S.P, R = S.R, k = P.id + '|' + P.updated + '|' + P.tasks.length + '|' + (R ? R.n : 0);
    if (SG.k === k) return SG;
    const sg = {}; P.tasks.forEach((t, i) => { if (i > 0) sg[t.id] = h36(sigS(t, R && R.C[i] ? R.C[i].sum : false)); });
    SG = { k, sg, gs: gSig(P) }; SG.all = h36(JSON.stringify(sg) + SG.gs); return SG;
  }
  /* تغییرات ساختاری نسبت به یک مبنا (فعالیت افزوده/حذف‌شده/تغییرکرده، تقویم و تاریخ شروع پروژه) */
  function structDiff(B) {
    if (!B || !B.x || !B.x.sg) return null;
    const cur = curSigs(), add = [], del = [], chg = [];
    for (const id in cur.sg) { if (!(id in B.x.sg)) add.push(id); else if (B.x.sg[id] !== cur.sg[id]) chg.push(id); }
    for (const id in B.x.sg) if (!(id in cur.sg)) del.push(id);
    const glob = B.x.gs != null && B.x.gs !== cur.gs;
    return { add, del, chg, glob, n: add.length + del.length + chg.length + (glob ? 1 : 0) };
  }
  /* چه چیزِ یک فعالیت نسبت به مبنا عوض شده */
  function whatChanged(B, id) {
    const P = S.P, R = S.R, i = R.idx.get(id); if (i == null) return [];
    const t = P.tasks[i], c = R.C[i], out = [];
    if (c.sum) return ['نام یا جایگاه در WBS'];
    const nm = (B.x.nm || {})[id]; if (nm != null && nm !== String(t.name || '').slice(0, nm.length)) out.push('نام');
    const b = B.t[id]; if (b && b[2] != null && b[2] !== c.dur) out.push('مدت ' + dg(b[2]) + ' ← ' + dg(c.dur));
    if (B.x.pr && (B.x.pr[id] || '') !== prS(t)) out.push('روابط');
    if (!out.length) out.push('قید، تقویم، نوع یا سطح');
    return out;
  }

  /* ---------- پیشرفت و تاریخ داده ---------- */
  function progInfo() {
    const P = S.P, C = S.R.C; let n = 0, last = -Infinity;
    for (let i = 1; i < P.tasks.length; i++) { if (C[i].sum) continue; const t = P.tasks[i]; if (t.af || t.as || (+C[i].eff || 0) > 0) n++; for (const x of [t.as, t.af]) { const d = x ? iso2dn(x) : null; if (d != null && d > last) last = d; } }
    return { n, dd: Math.max(S.asOf + 1, last + 1) };
  }

  /* ---------- برنامه‌ی ارسالی: در خود سند ثابت می‌ماند ---------- */
  function snapBuild(f) {
    const P = S.P, R = S.R, T = P.tasks, C = R.C, kind = kindOf(f), pg = progInfo(), fc = kind !== 'base' && pg.n > 0;
    const t = {}, ms = [];
    for (let i = 1; i < T.length; i++) {
      const c = C[i]; if (c.sum) continue; const tk = T[i];
      const s = fc && c.xs != null ? c.xs : c.es, e = fc && c.xf != null ? c.xf : c.ef;
      t[tk.id] = [s, e, c.dur, Math.round(c.w || 0)];
      if (tk.ms) ms.push({ id: tk.id, n: String(tk.name || '').slice(0, 90), d: e, a: fc && (tk.af || (+c.eff || 0) >= 1) ? 1 : 0 });
    }
    const x = blExtra(); Object.keys(x.nm).forEach(k => { x.nm[k] = x.nm[k].slice(0, 60); });
    const cs = curSigs(); x.sg = Object.assign({}, cs.sg); x.gs = cs.gs; x.v = 2; x.fc = fc ? 1 : 0;
    const B = blGet(), st = stOf(t), fin = finOf(t), nL = T.reduce((a, tk, i) => a + (i > 0 && !C[i].sum ? (tk.pr || []).length : 0), 0);
    const crit = T.reduce((a, tk, i) => a + (i > 0 && !C[i].sum && !(fc && (+C[i].eff || 0) >= 1) && (fc ? C[i].xcrit : C[i].crit) ? 1 : 0), 0);
    ms.forEach(m => { m.b = B && B.t[m.id] ? B.t[m.id][1] : null; }); ms.sort((a, b) => a.d - b.d);
    /* ردیف‌های جدول برنامه تا سطح انتخاب‌شده */
    const L = lvOf(f), lv0 = T[0].lvl | 0, rows = [];
    for (let i = 1; i < T.length; i++) {
      const tk = T[i], c = C[i]; if ((tk.lvl | 0) - lv0 + 1 > L) continue;
      let s, e; if (c.sum) { s = Infinity; e = -Infinity; c.lv.forEach(j => { const v = t[T[j].id]; if (v) { if (v[0] < s) s = v[0]; if (v[1] > e) e = v[1]; } }); if (!isFinite(s)) continue; } else { const v = t[tk.id]; s = v[0]; e = v[1]; }
      rows.push({ w: String(c.wbs || ''), n: String(tk.name || '').slice(0, 90), l: (tk.lvl | 0) - lv0, s, f: e, d: tk.ms ? 0 : c.sum ? safe(() => calDiff(R.cal, s - 1, e), e - s + 1) : c.dur, g: c.sum ? 1 : 0, m: tk.ms ? 1 : 0 });
      if (rows.length >= 400) break;
    }
    /* مقایسه با مبنای جاری */
    let cmp = null;
    if (B) {
      const D = structDiff(B), list = [];
      if (D) {
        D.add.forEach(id => { const i = R.idx.get(id); if (i != null && !C[i].sum) list.push({ id, k: 'add', b: t[id] ? [t[id][0], t[id][1]] : null }); });
        D.del.forEach(id => { if (B.t[id]) list.push({ id, k: 'del', a: [B.t[id][0], B.t[id][1]], n: ((B.x || {}).nm || {})[id] || id }); });
        D.chg.forEach(id => { const i = R.idx.get(id); if (i == null || C[i].sum) return; list.push({ id, k: 'chg', w: whatChanged(B, id), a: B.t[id] ? [B.t[id][0], B.t[id][1]] : null, b: t[id] ? [t[id][0], t[id][1]] : null }); });
      }
      let moved = 0; const mv = [];
      for (const id in t) { const a = B.t[id]; if (!a || (D && (D.chg.includes(id)))) continue; if (a[0] !== t[id][0] || a[1] !== t[id][1]) { moved++; mv.push({ id, k: 'mv', a: [a[0], a[1]], b: [t[id][0], t[id][1]] }); } }
      mv.sort((p, q) => Math.abs(q.b[1] - q.a[1]) - Math.abs(p.b[1] - p.a[1]));
      cmp = { rev: B.rev || 0, finA: blFin(B), finB: fin, add: D ? D.add.length : null, del: D ? D.del.length : null, chg: D ? D.chg.length : null, glob: D ? D.glob : false, moved, rows: list.concat(mv).slice(0, 150) };
    }
    return {
      at: Date.now(), by: S.db.uid || '', kind, fc: fc ? 1 : 0, asOf: dn2iso(S.asOf), dd: fc ? dn2iso(pg.dd) : (P.info.start || dn2iso(st)), sig: curSigs().all, lv: L,
      t, x, ms, rows, cmp,
      k: { st, fin, nT: Object.keys(t).length, nM: ms.length, nL, crit, act: C[0].eff || 0, plan: C[0].plan || 0, fc: R.fcEnd != null && isFinite(R.fcEnd) ? R.fcEnd : null, base: B ? { rev: B.rev || 0, fin: blFin(B), at: B.at } : null, nextRev: nextRev() }
    };
  }
  const spOf = f => (f.sp = f.sp || { why: [], chg: [], dl: [] });
  function refresh(f) {
    const sp = spOf(f), sn = safe(() => snapBuild(f), null); if (!sn) return false;
    sp.snap = sn; sp.kind = sn.kind;
    const size = new Blob([JSON.stringify(f)]).size; if (size > 235000) toast('حجم سند زیاد است (' + dg(Math.round(size / 1024)) + ' کیلوبایت)؛ جزئیات جدول برنامه را کمتر کنید', 'bad');
    return true;
  }
  /* تغییرهای تأییدشده‌ای که در WBS اعمال شده‌اند ولی هنوز در هیچ مبنایی نیستند */
  const inBase = c => !!c.blRev || (c.applied || {}).bl != null;
  const chgInWbs = () => chgL().filter(c => !inBase(c) && ((c.applied || {}).mode || (c.applied || {}).task));
  const chgNoDays = () => chgL().filter(c => (c.st === 'apr' || c.st === 'impl') && !inBase(c) && !(+((c.apr || {}).days)));
  const chgWbsPending = () => chgL().filter(c => c.st === 'apr' && +((c.apr || {}).days) && !(c.applied || {}).mode && !inBase(c));
  /* هر تغییری که پیش از ساخت برنامه‌ی ارسالی در WBS اعمال شده، جزو همان برنامه است */
  const chgOfSnap = (sn, sel) => [...new Set((sel || []).concat(chgInWbs().filter(c => ((c.applied || {}).at || 0) <= sn.at).map(c => c.id)))];

  /* ---------- شماره‌ی بازنگری بعدی و ثبت مبنا ---------- */
  function nextRev() { const P = S.P, all = [P.baseline].concat(P.bls || []).filter(b => b && b.t); return all.length ? Math.max(...all.map(b => +b.rev || 0)) + 1 : 0; }
  const regOf = key => { const P = S.P; if (P.baseline && P.baseline.src && P.baseline.src.key === key) return P.baseline; return (P.bls || []).find(b => b.src && b.src.key === key) || null; };
  function register(o) {
    const P = S.P, now = Date.now(), by = S.db.uid || '', rev = nextRev(), cur = P.baseline;
    if (cur && cur.t) P.bls = bls().concat(Object.assign({}, cur, { rev: cur.rev || 0, sup: { at: now, by, to: rev } }));
    P.baseline = { at: now, by, asOf: dn2iso(S.asOf), dd: o.snap.dd, t: o.snap.t, x: o.snap.x, rev, kind: o.kind, reason: String(o.reason || '').slice(0, 300), chg: o.chg || [], dl: o.dl || [], src: o.src || null, apr: o.apr || null };
    (o.chg || []).forEach(id => { const c = chgOf(id); if (c) { c.blRev = rev; c.applied = Object.assign({}, c.applied, { bl: rev }); } });
    (P.blLog = P.blLog || []).push({ at: now, by, what: 'ثبت ' + revL(rev) + ' — ' + (o.reason || '') });
    commit(); return rev;
  }

  /* ---------- مبنای خودکار سامانه (آبان ۱۴۰۵): بایگانی، برگشت‌پذیر ---------- */
  const autoMig = new Set();
  /* ?nomig=1: بازبینی فقط‌خواندنی بدون اجرای گذارهای یک‌باره */
  const noMig = () => { try { return /[?&]nomig=1\b/.test(location.search); } catch (e) { return false; } };
  function autoArchive() {
    const P = S.P; if (!P || !P.info || P.info.kind === 'office' || autoMig.has(P.id) || !S.R || S.R.P !== P || noMig()) return;
    if (!S.db || S.db.state !== 'ready' || isRO() || !chgAdm()) return;
    autoMig.add(P.id);
    const B = P.baseline; if (!B || B.auto !== 'cpm2' || (P.bls || []).length || P.info.blAutoArch || chgL().some(c => (c.applied || {}).bl != null)) return;
    const now = Date.now(), by = S.db.uid || '';
    P.blAuto = Object.assign({}, B, { arch: { at: now, by } }); P.baseline = null; P.info.blAutoArch = 1;
    (P.blLog = P.blLog || []).push({ at: now, by, what: 'مبنای خودکار سامانه (Rev.0، ثبت خودکار آبان ۱۴۰۵) بایگانی شد؛ هنوز برنامه‌ای تأیید نشده است' });
    commit({ quiet: true }); render();
  }
  afterRender(() => { safe(autoArchive); });
  /* از این پس هیچ مبنایی خودکار ساخته نمی‌شود */
  try {
    cpmMigrate = function () {
      const P = S.P; if (!P || !P.info || P.info.kind === 'office' || P.info.cpmV >= 2 || CPM_MIG.has(P.id) || !S.R || S.R.P !== P || noMig()) return;
      if (!S.db || S.db.state !== 'ready' || isRO() || !chgAdm()) return;
      CPM_MIG.add(P.id); P.info.cpmV = 2; commit();
    };
  } catch (e) { errLog(e, 'bl2.mig'); }
  ACT['bl2.auto'] = async () => {
    const P = S.P; if (!adm() || !P.blAuto) return;
    if (P.baseline) return toast('برنامه‌ی مبنای دیگری ثبت شده است؛ مبنای خودکار فقط وقتی برمی‌گردد که مبنایی نباشد', 'bad');
    if (!(await confirmDlg('مبنای خودکار سامانه (تاریخ‌های پیش از اصلاح موتور زمان‌بندی) دوباره مبنای پروژه شود؟ این مبنا را کارفرما تأیید نکرده است.', { ok: 'بازگرداندن' }))) return;
    const b = Object.assign({}, P.blAuto); delete b.arch; P.baseline = b; delete P.blAuto;
    (P.blLog = P.blLog || []).push({ at: Date.now(), by: S.db.uid || '', what: 'بازگرداندن مبنای خودکار سامانه' });
    commit(); toast('مبنای خودکار برگشت', 'ok');
  };

  /* ---------- فرم: پیش‌فرض‌ها، ویرایش، اعتبارسنجی ---------- */
  let NEXT = null;
  function defaults(f) {
    const P = S.P, x = f.f = f.f || {}, B = blGet(), D = B ? structDiff(B) : null, want = NEXT || {};
    x.to = x.to || P.info.employer || '';
    const k = want.kind || (!B ? 'base' : (D && D.n) || chgInWbs().length ? 'rev' : 'upd');
    x.kind = KIND[k]; x.lv = x.lv || LV_OPTS[1];
    const sp = spOf(f); sp.chg = want.chg || (k === 'rev' ? chgInWbs().map(c => c.id) : []);
    sp.why = want.why || (sp.chg.length ? ['vo'] : []); sp.dl = [];
    NEXT = null;
  }
  const _new = ACT['fm.new'];
  ACT['fm.new'] = function (el) {
    const r = _new.apply(this, arguments);
    try { const E = S.fmE; if (E && E.isNew && isSp(E.f) && !(E.f.sp && E.f.sp.snap)) { defaults(E.f); refresh(E.f); E.dirty = true; render(); } } catch (e) { errLog(e, 'bl2.new'); }
    return r;
  };
  const _ff = CHG['fm.f'];
  CHG['fm.f'] = function (el) {
    const r = _ff.apply(this, arguments);
    try { const E = S.fmE; if (E && !E.ro && isSp(E.f) && (el.dataset.f === 'kind' || el.dataset.f === 'lv')) { if (el.dataset.f === 'kind' && kindOf(E.f) !== 'rev') spOf(E.f).why = []; refresh(E.f); E.dirty = true; render(); } } catch (e) { errLog(e, 'bl2.f'); }
    return r;
  };
  const _val = fmValidate;
  fmValidate = function (f) {
    const m = _val.apply(this, arguments); if (!isSp(f) || m) return m;
    const k = kindOf(f), B = blGet(), sp = f.sp || {}, sn = sp.snap;
    if (k === 'base' && B) return 'برنامه‌ی مبنای ' + revL(B.rev) + ' ثبت شده است؛ برای تغییر آن «بازنگری برنامه» را انتخاب کنید';
    if (k === 'rev' && !B) return 'هنوز برنامه‌ی مبنایی ثبت نشده است؛ نخست «برنامه‌ی پایه» را ارسال و پس از تأیید ثبت کنید';
    if (!sn || !sn.t) return 'موارد ناقص: برنامه‌ی ارسالی (دکمه‌ی «ساختن از برنامه»)';
    if (sn.kind !== k) return 'نوع ارسال عوض شده؛ «به‌روزرسانی از برنامه» را بزنید';
    if (sn.sig !== curSigs().all) return 'برنامه بعد از ساخت این سند تغییر کرده؛ «به‌روزرسانی از برنامه» را بزنید';
    if (k === 'rev' && !(sp.why || []).length) return 'موارد ناقص: دلیل بازنگری';
    if (k === 'rev' && !String((f.f || {}).nar || '').trim()) return 'موارد ناقص: شرح برنامه و دلایل تغییرات (Narrative)';
    return '';
  };
  const _subj = fmSubj;
  fmSubj = function (f) {
    if (!isSp(f)) return _subj.apply(this, arguments);
    const k = kindOf(f), sn = (f.sp || {}).snap;
    return KIND_S[k] + (k === 'rev' && sn ? ' ' + revL(sn.k.nextRev) : k === 'base' ? ' ' + revL(0) : '') + (sn ? ' — تاریخ داده ' + fmtIso(sn.dd) : '');
  };
  const _save = fmSave;
  fmSave = async function (submit) {
    const E = S.fmE;
    if (E && !E.ro && isSp(E.f)) { const size = new Blob([JSON.stringify(E.f)]).size; if (size > 245000) return toast('حجم سند (' + dg(Math.round(size / 1024)) + ' کیلوبایت) از سقف ذخیره بیشتر است؛ جزئیات جدول برنامه را کمتر کنید', 'bad'); }
    return _save.apply(this, arguments);
  };
  /* نامه‌ی همراه */
  const _trl = ACT['ltx.trl'];
  if (typeof _trl === 'function') ACT['ltx.trl'] = function (el) {
    const f = safe(() => fmOf(el.dataset.key), null), r = _trl.apply(this, arguments);
    try {
      const l = S.ui.ltr && S.ui.ltr.ed;
      if (isSp(f) && l) {
        const k = kindOf(f), sn = (f.sp || {}).snap || {}, nm = String((S.P.info || {}).name || '').trim(), pn = !nm ? 'پروژه' : /^پروژه/.test(nm) ? nm : 'پروژه‌ی ' + nm, due = (fmCfg().due || {})[TP] != null ? +fmCfg().due[TP] : FM_T[TP].due;
        l.subj = k === 'base' ? 'ارسال برنامه‌ی زمان‌بندی پایه جهت بررسی و تأیید' : k === 'rev' ? 'ارسال بازنگری ' + revL((sn.k || {}).nextRev) + ' برنامه‌ی زمان‌بندی جهت بررسی و تأیید' : 'ارسال به‌روزرسانی برنامه‌ی زمان‌بندی تا تاریخ ' + fmtIso(sn.dd ? dn2iso(iso2dn(sn.dd) - 1) : sn.asOf);
        l.body = 'به پیوست ' + (k === 'base' ? 'برنامه‌ی زمان‌بندی پایه‌ی ' : k === 'rev' ? 'بازنگری ' + revL((sn.k || {}).nextRev) + ' برنامه‌ی زمان‌بندی ' : 'به‌روزرسانی برنامه‌ی زمان‌بندی ') + pn + ' به شماره‌ی ' + (f.no || '') + ' (تاریخ داده ' + (sn.dd ? fmtIso(sn.dd) : '—') + ')، همراه با فایل برنامه (XER)' + (k === 'rev' ? ' و شرح تغییرات و دلایل آن' : '')
          + (k === 'upd' ? '، جهت استحضار ارسال می‌گردد.' : '، جهت بررسی و تأیید ارسال می‌گردد. خواهشمند است نتیجه‌ی بررسی را ظرف ' + dg(due || 21) + ' روز اعلام فرمایید.');
        render();
      }
    } catch (e) { errLog(e, 'bl2.trl'); }
    return r;
  };

  /* ---------- نمایش برنامه‌ی ارسالی ---------- */
  const kpi = (l, v, s, cls) => '<div class="kpi"><label>' + l + '</label><div class="n ' + (cls || '') + '" style="font-size:18px">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  function snapKpis(sn) {
    const k = sn.k, b = k.base, v = b && b.fin != null ? k.fin - b.fin : null;
    return '<div class="kpis mb12">' + kpi('تاریخ داده', fmtIso(sn.dd), sn.fc ? 'با پیشرفت تا ' + fmtIso(sn.asOf) : 'بدون پیشرفت — آغاز پروژه')
      + kpi('شروع و پایان', fmtD(k.st) + ' – ' + fmtD(k.fin), b && v != null ? (v ? dd2(v) + ' روز نسبت به مبنای ' + revL(b.rev) : 'همان پایان مبنای ' + revL(b.rev)) : '', v > 0 ? 'bad' : '')
      + kpi('فعالیت / نقطه‌ی عطف / رابطه', dg(k.nT - k.nM) + ' / ' + dg(k.nM) + ' / ' + dg(k.nL), dg(k.crit) + ' فعالیت بحرانی')
      + (sn.fc ? kpi('پیشرفت واقعی / برنامه‌ای', fmtP(k.act, 1) + ' / ' + fmtP(k.plan, 1), b ? 'نسبت به مبنای ' + revL(b.rev) : 'نسبت به برنامه‌ی جاری') : '')
      + '</div>';
  }
  function cmpTable(sn, max) {
    const C = sn.cmp; if (!C) return '';
    const R = S.R, nmOf = r => { const i = R.idx.get(r.id); return i != null ? S.P.tasks[i].name : r.n || r.id; };
    const lbl = { add: 'افزوده', del: 'حذف‌شده', chg: 'تغییر کرده', mv: 'جابه‌جا' };
    const rows = (C.rows || []).slice(0, max || 60).map(r => '<tr><td style="direction:ltr;text-align:right" class="sm">' + esc(r.id) + '</td><td>' + esc(String(nmOf(r)).slice(0, 70)) + '</td><td class="sm">' + lbl[r.k] + (r.w ? ' — ' + esc(r.w.join('، ')) : '') + '</td><td class="nw">' + (r.a ? fmtD(r.a[1]) : '—') + '</td><td class="nw">' + (r.b ? fmtD(r.b[1]) : '—') + '</td><td class="num">' + (r.a && r.b ? dd2(r.b[1] - r.a[1]) : '') + '</td></tr>').join('');
    const head = 'نسبت به مبنای ' + revL(C.rev) + ': پایان ' + fmtD(C.finA) + ' ← ' + fmtD(C.finB) + ' (' + (C.finB - C.finA ? dd2(C.finB - C.finA) + ' روز' : 'بدون تغییر') + ')'
      + (C.add != null ? '؛ ' + dg(C.add) + ' فعالیت افزوده، ' + dg(C.del) + ' حذف‌شده، ' + dg(C.chg) + ' تغییرکرده' : '') + (C.glob ? '؛ تقویم یا تاریخ شروع پروژه تغییر کرده' : '') + '؛ ' + dg(C.moved) + ' فعالیت با تاریخ متفاوت.';
    return '<p class="sm" style="margin:0 0 6px">' + head + '</p>' + (rows ? '<div class="twrap free" style="max-height:360px"><table class="tbl dense"><thead><tr><th style="width:70px">شناسه</th><th>فعالیت</th><th style="width:190px">تغییر</th><th style="width:96px">پایان (مبنا)</th><th style="width:96px">پایان (ارسالی)</th><th class="num" style="width:56px">روز</th></tr></thead><tbody>' + rows + '</tbody></table></div>' + ((C.rows || []).length > (max || 60) ? '<p class="hint mt4">' + dg(max || 60) + ' ردیف از ' + dg(C.rows.length) + ' ردیف نشان داده شده است.</p>' : '') : '');
  }
  function msTable(sn) {
    if (!(sn.ms || []).length) return '';
    return '<div class="twrap free" style="max-height:320px"><table class="tbl dense"><thead><tr><th>نقطه‌ی عطف</th><th style="width:100px">طبق مبنای جاری</th><th style="width:100px">برنامه‌ی ارسالی</th><th class="num" style="width:56px">روز</th></tr></thead><tbody>'
      + sn.ms.map(m => '<tr><td>' + esc(m.n) + (m.a ? ' <span class="chip done"><i></i>محقق</span>' : '') + '</td><td class="nw">' + (m.b != null ? fmtD(m.b) : '—') + '</td><td class="nw">' + fmtD(m.d) + '</td><td class="num">' + (m.b != null ? dd2(m.d - m.b) : '') + '</td></tr>').join('') + '</tbody></table></div>';
  }
  const dlCodeOf = d => safe(() => dlCode(S.P, d), d.ev || '');
  function builder(E) {
    const f = E.f, sp = spOf(f), sn = sp.snap, k = kindOf(f), ro = E.ro, dis = ro ? 'disabled' : '';
    const changed = sn && sn.sig !== curSigs().all;
    let h = '<div class="sheet mb12" style="border-top-color:var(--brand)"><div class="sh"><h3>برنامه‌ی ارسالی</h3>'
      + (sn ? '<span class="xs mut">ساخته‌شده ' + esc(fmtD(ts2dn(sn.at))) + ' ساعت ' + esc(new Date(sn.at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })) + '</span>' : '')
      + '<span style="flex:1"></span>' + (ro ? '' : '<button class="btn sm" data-act="sp.refresh">' + ic('wand', 13) + ' ' + (sn ? 'به‌روزرسانی از برنامه' : 'ساختن از برنامه') + '</button>')
      + '<button class="btn sm" data-act="x.xer" ' + (k === 'base' ? 'data-np="1"' : '') + '>' + ic('dl', 13) + ' فایل P6 (XER)</button></div><div class="sb">';
    h += '<p class="hint" style="margin:0 0 8px">' + (k === 'base' ? 'برنامه‌ی پایه بدون پیشرفت و با تاریخ داده‌ی آغاز پروژه ارسال می‌شود؛ پس از تأیید کارفرما همین برنامه مبنای ' + revL(0) + ' می‌شود.'
      : k === 'rev' ? 'بازنگری، مثل کپی پروژه در P6، برنامه‌ی به‌روزشده تا تاریخ داده است: کارهای انجام‌شده با تاریخ واقعی و کارهای باقی‌مانده طبق منطق و مدت‌های بازنگری‌شده. پس از تأیید، مبنای ' + revL(sn ? sn.k.nextRev : nextRev()) + ' می‌شود و مبنای فعلی بایگانی می‌شود.'
        : 'به‌روزرسانی دوره‌ای پیشرفت و پیش‌بینی را گزارش می‌کند و برنامه‌ی مبنا را عوض نمی‌کند. اگر منطق، مدت یا فعالیت‌ها عوض شده‌اند، «بازنگری برنامه» بفرستید.') + '</p>';
    if (changed) h += '<div class="banner warn mb8">' + ic('warn', 16) + '<div>' + (ro ? 'برنامه بعد از ساخت این سند تغییر کرده است. این سند همان برنامه‌ی ارسالی را نگه می‌دارد؛ فایل XER از برنامه‌ی فعلی ساخته می‌شود.' : 'برنامه بعد از ساخت این سند تغییر کرده؛ «به‌روزرسانی از برنامه» را بزنید.') + '</div></div>';
    if (!sn) return h + '</div></div>';
    h += snapKpis(sn);
    if (k === 'rev') h += '<div class="fld mb8"><label>دلیل بازنگری</label><div class="row gap8" style="flex-wrap:wrap">' + WHY.map(w => '<label class="chk"><input type="checkbox" ' + dis + ' data-ch="sp.why" value="' + w[0] + '" ' + ((sp.why || []).includes(w[0]) ? 'checked' : '') + '> ' + esc(w[1]) + '</label>').join('') + '</div></div>';
    const co = chgInWbs().concat(chgNoDays()), cl = co.concat(chgL().filter(c => (sp.chg || []).includes(c.id) && !co.includes(c)));
    if (k === 'rev' && cl.length) h += '<div class="fld mb8"><label>دستورهای تغییرِ مرتبط (در WBS اعمال‌شده و هنوز بیرون از مبنا)</label>' + cl.map(c => '<label class="chk"><input type="checkbox" ' + dis + ' data-ch="sp.chg" value="' + c.id + '" ' + ((sp.chg || []).includes(c.id) ? 'checked' : '') + '> ' + ltr(c.no) + ' — ' + esc(c.title || '') + (+((c.apr || {}).days) ? ' (' + dg(c.apr.days) + ' روز' + ((c.apr || {}).ref ? '، ' + esc(c.apr.ref) : '') + ')' : '') + '</label>').join('') + '</div>';
    const wp = chgWbsPending(); if (!ro && k === 'rev' && wp.length) h += '<div class="banner warn mb8">' + ic('warn', 16) + '<div>' + dg(wp.length) + ' دستور تغییرِ تأییدشده با تمدید مدت هنوز در WBS اعمال نشده است (' + wp.map(c => esc(c.no)).join('، ') + '). اگر باید در این برنامه بیاید، نخست در «مدیریت تغییرات» آن را اعمال کنید و بعد «به‌روزرسانی از برنامه» را بزنید.</div></div>';
    const DL = (S.P.delays || []).filter(d => d.claim !== false);
    if (k === 'rev' && DL.length) h += '<details class="mb8" ' + ((sp.dl || []).length ? 'open' : '') + '><summary class="sm" style="cursor:pointer">رویدادهای تأخیرِ مرتبط (' + dg((sp.dl || []).length) + ' از ' + dg(DL.length) + ')</summary><div class="mt4">' + DL.map(d => '<label class="chk"><input type="checkbox" ' + dis + ' data-ch="sp.dl" value="' + esc(d.id) + '" ' + ((sp.dl || []).includes(d.id) ? 'checked' : '') + '> ' + ltr(dlCodeOf(d)) + ' — ' + esc(d.title || String(d.desc || '').slice(0, 60)) + (d.eotApr ? ' (تمدید تأییدشده ' + dg(d.eotApr) + ' روز)' : '') + '</label>').join('') + '</div></details>';
    if (sn.cmp) h += '<h4 class="mt8" style="margin:10px 0 6px">تغییرات نسبت به مبنای جاری</h4>' + cmpTable(sn, 60);
    if ((sn.ms || []).length) h += '<h4 style="margin:12px 0 6px">نقاط عطف</h4>' + msTable(sn);
    h += '<p class="hint mt8" style="margin-bottom:0">برای دیدن سند کامل (جدول برنامه تا سطح انتخاب‌شده با نمودار میله‌ای) «چاپ با سربرگ» را بزنید. فایل XER را همراه نامه بفرستید یا در بایگانی سند بارگذاری کنید.</p>';
    return h + '</div></div>';
  }
  /* ثبت مبنا از سندی که کارفرما تأیید کرده */
  function regSec(E) {
    if (!E.key) return '';
    const f = fmOf(E.key); if (!f) return '';
    const k = kindOf(f), s = fmStatus(f), sn = (f.sp || {}).snap, done = regOf(E.key);
    if (done) return '<div class="banner mb12" style="border-inline-start-color:var(--ok)">' + ic('check', 18) + '<div><b>این برنامه به‌عنوان مبنای ' + revL(done.rev) + ' ثبت شد</b> — ' + fmtD(ts2dn(done.at)) + ' (' + esc(drName(done.by)) + ')' + (S.P.baseline === done ? '' : '؛ اکنون مبنای جاری نیست') + '.</div></div>';
    if (k === 'upd' || !sn) return '';
    const ok = s.st === 'cl' && s.r && (+s.r.code === 1 || +s.r.code === 2), late = s.st === 'late';
    if (!ok && !late) return '';
    if (!adm()) return '<div class="banner mb12">' + ic('base', 18) + '<div>' + (ok ? 'کارفرما این برنامه را تأیید کرده است' : 'مهلت بررسی کارفرما گذشته است') + '؛ ثبت آن به‌عنوان برنامه‌ی مبنا با مسئول کنترل پروژه است.</div></div>';
    const rev = nextRev();
    if (ok) return '<div class="sheet mb12" style="border-top-color:var(--ok)"><div class="sh"><h3>ثبت به‌عنوان برنامه‌ی مبنا</h3></div><div class="sb"><p class="sm" style="margin-top:0">کارفرما با ' + esc(FM_CODE[s.r.code] || '') + (s.r.ref ? ' (نامه‌ی ' + esc(s.r.ref) + ')' : '') + ' در ' + fmtIso(s.r.date) + ' این برنامه را تأیید کرده است. با ثبت، همین برنامه‌ی ارسالی (تاریخ داده ' + fmtIso(sn.dd) + ') مبنای ' + revL(rev) + ' می‌شود' + (blGet() ? ' و مبنای ' + revL(blGet().rev) + ' بایگانی می‌شود' : '') + '.</p><div class="acts"><button class="btn pri" data-act="sp.reg" data-key="' + esc(E.key) + '">' + ic('check', 15) + ' ثبت مبنای ' + revL(rev) + '</button></div></div></div>';
    return '<div class="sheet mb12" style="border-top-color:var(--warn)"><div class="sh"><h3>پذیرش ضمنی (نبودِ پاسخ در مهلت بررسی)</h3></div><div class="sb"><p class="sm" style="margin-top:0">مهلت بررسی کارفرما (' + fmtD(s.due) + ') گذشته و پاسخی ثبت نشده است. اگر قرارداد نبودِ پاسخ در این مهلت را پذیرش برنامه حساب می‌کند (مثلاً FIDIC 2017، بند 8.3)، می‌توانید با ذکر بند قرارداد آن را مبنای ' + revL(rev) + ' ثبت کنید. اگر پاسخ کارفرما بعداً رسید، در بخش «ثبت پاسخ کارفرما» ثبت کنید.</p>'
      + fld('بند قرارداد و توضیح', '<input type="text" id="spDeem" placeholder="مثلاً: شرایط عمومی، بند ۸-۳ — پاسخی در ۲۱ روز دریافت نشد">') + '<div class="acts mt8"><button class="btn" data-act="sp.reg" data-key="' + esc(E.key) + '" data-deem="1">ثبت مبنای ' + revL(rev) + ' (پذیرش ضمنی)</button></div></div></div>';
  }
  const _ed = fmEditor;
  fmEditor = function () {
    const h = _ed.apply(this, arguments);
    try {
      const E = S.fmE; if (!E || !isSp(E.f)) return h;
      const b = builder(E), at = h.indexOf('<h3>امضاکنندگان</h3>');
      let s = at >= 0 ? h.lastIndexOf('<div class="sheet mb12">', at) : -1; if (s < 0) s = h.lastIndexOf('<div class="dr-bar">');
      let out = s < 0 ? h + b : h.slice(0, s) + b + h.slice(s);
      /* ثبت مبنا بالای صفحه، کنار پاسخ کارفرما */
      const rg = regSec(E), m = out.indexOf('<div class="sheet mb12"><div class="sh"><h3>مشخصات</h3>');
      if (rg) out = m >= 0 ? out.slice(0, m) + rg + out.slice(m) : out + rg;
      return out;
    } catch (e) { errLog(e, 'bl2.ed'); return h; }
  };
  const spEd = (fn, rr) => fmEd(f => { if (isSp(f)) fn(spOf(f), f); }, rr);
  const tog = (arr, v, on) => { const s = new Set(arr || []); if (on) s.add(v); else s.delete(v); return [...s]; };
  CHG['sp.why'] = el => spEd(sp => { sp.why = tog(sp.why, el.value, el.checked); });
  CHG['sp.chg'] = el => spEd(sp => { sp.chg = tog(sp.chg, el.value, el.checked); });
  CHG['sp.dl'] = el => spEd(sp => { sp.dl = tog(sp.dl, el.value, el.checked); });
  ACT['sp.refresh'] = () => { const E = S.fmE; if (!E || E.ro || !isSp(E.f)) return; if (refresh(E.f)) { E.dirty = true; render(); toast('برنامه‌ی ارسالی از برنامه‌ی فعلی ساخته شد', 'ok'); } };
  ACT['sp.reg'] = async el => {
    const P = S.P, key = el.dataset.key, f = fmOf(key); if (!adm() || !f || !isSp(f) || f.pid !== P.id) return;
    const k = kindOf(f), s = fmStatus(f), sp = f.sp || {}, sn = sp.snap, deem = el.dataset.deem === '1';
    if (!sn || !sn.t || k === 'upd') return;
    if (regOf(key)) return toast('این برنامه قبلاً ثبت شده است', 'bad');
    const ok = s.st === 'cl' && s.r && (+s.r.code === 1 || +s.r.code === 2);
    if (!deem && !ok) return toast('فقط برنامه‌ای که کارفرما تأیید کرده (کد ۱ یا ۲) مبنا می‌شود', 'bad');
    if (deem && s.st !== 'late') return toast('پذیرش ضمنی فقط بعد از گذشتن مهلت بررسی و بدون پاسخ کارفرما', 'bad');
    const note = deem ? (($('#spDeem') || {}).value || '').trim() : ''; if (deem && !note) return toast('بند قرارداد یا توضیح پذیرش ضمنی را بنویسید', 'bad');
    const rev = nextRev(), cur = blGet();
    if (!(await confirmDlg('برنامه‌ی ارسالی ' + esc(f.no || '') + ' (تاریخ داده ' + fmtIso(sn.dd) + '، پایان ' + fmtD(sn.k.fin) + ') به‌عنوان مبنای ' + revL(rev) + ' ثبت شود؟' + (cur ? '<br>مبنای ' + revL(cur.rev) + ' بایگانی می‌شود و پیشرفت برنامه‌ای، انحراف‌ها و تأخیرها از این پس با ' + revL(rev) + ' سنجیده می‌شوند.' : '<br>پیشرفت برنامه‌ای، انحراف‌ها و تأخیرها از این پس با این مبنا سنجیده می‌شوند.'), { ok: 'ثبت مبنا' }))) return;
    const apr = deem ? { deemed: 1, date: dn2iso(s.due), note } : { code: +s.r.code, date: s.r.date, ref: s.r.ref || '', note: s.r.note || '' };
    const why = (sp.why || []).map(w => WHY_L[w]).filter(Boolean).join('، ');
    register({ snap: sn, kind: k, chg: chgOfSnap(sn, sp.chg), dl: sp.dl || [], src: { key, no: f.no || '', rev: f.rev, sent: (f.sent || {}).date || '' }, apr, reason: (k === 'base' ? 'برنامه‌ی پایه' : 'بازنگری' + (why ? ': ' + why : '')) + ' — ' + (f.no || '') + (deem ? ' (پذیرش ضمنی)' : '') });
    toast('مبنای ' + revL(rev) + ' ثبت شد', 'ok');
  };
  /* بازگشت از فرم به صفحه‌ی مبنا وقتی از همان‌جا باز شده */
  const _back = ACT['fm.back'];
  ACT['fm.back'] = function () { const E = S.fmE; if (E && isSp(E.f) && S.ui.spRet) { S.fmE = null; S.ui.spRet = false; return blGo(); } return _back.apply(this, arguments); };

  /* ---------- چاپ سند ---------- */
  const PCSS = '<style>.spp .spb{position:relative;height:9px;background:#eef1f4;border-radius:2px;min-width:120px}.spp .spb i{position:absolute;top:0;bottom:0;background:#4a6fa5;border-radius:2px}.spp .spb i.g{background:#2b3a4a;top:2px;bottom:2px}.spp .spb i.m{width:7px!important;background:#c0392b;transform:rotate(45deg) scale(.8)}.spp td.l1{font-weight:700}.spp td.l2{font-weight:600}.spp .cap{font-size:10px;color:#6B7480;margin:2px 0 8px}</style>';
  function printHtml(f, s) {
    const P = S.P, x = f.f || {}, sp = f.sp || {}, sn = sp.snap, k = kindOf(f), T = FM_T[TP];
    const title = k === 'base' ? 'ارسال برنامه‌ی زمان‌بندی پایه' : k === 'rev' ? 'ارسال بازنگری ' + revL(sn ? sn.k.nextRev : nextRev()) + ' برنامه‌ی زمان‌بندی' : 'ارسال به‌روزرسانی برنامه‌ی زمان‌بندی';
    let h = PCSS + rHead(esc(title), f.no ? 'شماره: ' + ltr(f.no) : 'پیش‌نویس');
    h += rKv([['شماره', f.no ? ltr(f.no) : '—'], ['تاریخ', fmtD(Math.floor((f.subAt || f.at) / DAY), 'long')], ['به', esc(x.to || P.info.employer || 'کارفرما')], ['از', esc(P.info.contractor || 'پیمانکار')], ['نوع ارسال', esc(KIND[k])], ['تاریخ داده (Data Date)', sn ? fmtIso(sn.dd, 'long') : '—']]);
    if (String(x.nar || '').trim()) h += '<div class="fm-blk"><div class="fm-blkh">شرح برنامه و دلایل تغییرات</div><div class="fm-blkb"><span style="white-space:pre-wrap">' + esc(x.nar) + '</span></div></div>';
    if (k === 'rev' && (sp.why || []).length) h += '<p><b>دلیل بازنگری:</b> ' + esc(sp.why.map(w => WHY_L[w]).filter(Boolean).join('، ')) + '</p>';
    const chs = (sp.chg || []).map(id => chgOf(id)).filter(Boolean);
    if (chs.length) h += '<h2>دستورهای تغییرِ مرتبط</h2>' + rTbl([['شماره', '', '90px'], ['عنوان'], ['مرجع تأیید', '', '120px'], ['تمدید (روز)', 'n', '70px']], chs.map(c => '<tr><td>' + ltr(c.no) + '</td><td>' + esc(c.title || '') + '</td><td>' + esc((c.apr || {}).ref || '') + (c.apr && c.apr.date ? ' — ' + fmtIso(c.apr.date) : '') + '</td><td class="n">' + ((c.apr || {}).days ? dg(c.apr.days) : '—') + '</td></tr>'));
    const dls = (sp.dl || []).map(id => (P.delays || []).find(d => d.id === id)).filter(Boolean);
    if (dls.length) h += '<h2>رویدادهای تأخیرِ مرتبط</h2>' + rTbl([['کد', '', '70px'], ['عنوان'], ['از', '', '90px'], ['تا', '', '90px'], ['تمدید تأییدشده', 'n', '80px']], dls.map(d => '<tr><td>' + ltr(dlCodeOf(d)) + '</td><td>' + esc(d.title || String(d.desc || '').slice(0, 80)) + '</td><td>' + (d.from ? fmtIso(d.from) : '—') + '</td><td>' + (d.to ? fmtIso(d.to) : '—') + '</td><td class="n">' + (d.eotApr ? dg(d.eotApr) : '—') + '</td></tr>'));
    if (sn) {
      const K = sn.k, b = K.base;
      h += '<h2>شاخص‌های برنامه</h2>' + rKv([['شروع پروژه', fmtD(K.st)], ['پایان طبق این برنامه', fmtD(K.fin)]].concat(b ? [['پایان طبق مبنای ' + revL(b.rev), fmtD(b.fin)], ['اختلاف', K.fin - b.fin ? dd2(K.fin - b.fin) + ' روز' : 'بدون تغییر', K.fin > b.fin ? 'bad' : '']] : []).concat([['فعالیت‌ها', dg(K.nT - K.nM)], ['نقاط عطف', dg(K.nM)], ['روابط', dg(K.nL)], ['فعالیت‌های بحرانی', dg(K.crit)]]).concat(sn.fc ? [['پیشرفت واقعی', fmtP(K.act, 1)], ['پیشرفت برنامه‌ای', fmtP(K.plan, 1)]] : []));
      if (sn.cmp && k !== 'base') {
        const C = sn.cmp;
        h += '<h2>تغییرات نسبت به مبنای ' + revL(C.rev) + '</h2><p>' + (C.add != null ? dg(C.add) + ' فعالیت افزوده، ' + dg(C.del) + ' حذف‌شده، ' + dg(C.chg) + ' تغییرکرده؛ ' : '') + dg(C.moved) + ' فعالیت با تاریخ متفاوت' + (C.glob ? '؛ تقویم یا تاریخ شروع پروژه تغییر کرده است' : '') + '.</p>';
        const rr = (C.rows || []).filter(r => r.k !== 'mv').slice(0, 80), lbl = { add: 'افزوده', del: 'حذف‌شده', chg: 'تغییر کرده' };
        if (rr.length) h += rTbl([['شناسه', '', '60px'], ['فعالیت'], ['تغییر', '', '150px'], ['پایان (مبنا)', '', '80px'], ['پایان (جدید)', '', '80px']], rr.map(r => { const i = S.R.idx.get(r.id); return '<tr><td>' + ltr(r.id) + '</td><td>' + esc(String(i != null ? P.tasks[i].name : r.n || '').slice(0, 80)) + '</td><td>' + lbl[r.k] + (r.w ? ' — ' + esc(r.w.join('، ')) : '') + '</td><td>' + (r.a ? fmtD(r.a[1]) : '—') + '</td><td>' + (r.b ? fmtD(r.b[1]) : '—') + '</td></tr>'; }));
      }
      if ((sn.ms || []).length) h += '<h2>نقاط عطف</h2>' + rTbl([['نقطه‌ی عطف'], [b ? 'طبق مبنای ' + revL(b.rev) : 'مبنا', '', '90px'], ['این برنامه', '', '90px'], ['روز', 'n', '50px']], sn.ms.map(m => '<tr><td>' + esc(m.n) + (m.a ? ' (محقق)' : '') + '</td><td>' + (m.b != null ? fmtD(m.b) : '—') + '</td><td>' + fmtD(m.d) + '</td><td class="n">' + (m.b != null ? dd2(m.d - m.b) : '') + '</td></tr>'));
      if ((sn.rows || []).length) {
        const a = K.st, z = Math.max(K.fin, a + 1), span = z - a + 1, pct = v => Math.max(0, Math.min(100, (v - a) / span * 100)).toFixed(2);
        h += '<h2>برنامه ' + (sn.lv >= 99 ? '(همه‌ی فعالیت‌ها)' : 'تا سطح ' + dg(sn.lv) + ' WBS') + '</h2><div class="cap">' + fmtD(a) + ' تا ' + fmtD(z) + (sn.fc ? ' — کارهای انجام‌شده با تاریخ واقعی' : '') + '</div>'
          + rTbl([['کد WBS', '', '60px'], ['شرح'], ['شروع', '', '72px'], ['پایان', '', '72px'], ['مدت (روز کاری)', 'n', '48px'], ['', '', '32%']], sn.rows.map(r => '<tr><td>' + dg(r.w) + '</td><td class="l' + Math.min(3, r.l) + '" style="padding-inline-start:' + (4 + Math.max(0, r.l - 1) * 9) + 'px">' + esc(r.n) + '</td><td>' + fmtD(r.s) + '</td><td>' + fmtD(r.f) + '</td><td class="n">' + dg(r.m ? 0 : r.d != null ? r.d : r.f - r.s + 1) + '</td><td><div class="spb"><i class="' + (r.m ? 'm' : r.g ? 'g' : '') + '" style="right:' + pct(r.s) + '%;width:' + (r.m ? 0 : Math.max(0.6, (r.f - r.s + 1) / span * 100).toFixed(2)) + '%"></i></div></td></tr>'));
      }
    }
    h += '<p class="note">پیوست: فایل برنامه برای Primavera P6 (XER)' + (sn && sn.rows && sn.lv < 99 ? '؛ جدول کامل فعالیت‌ها در همان فایل است' : '') + '.</p>';
    if (f.sent) h += '<p class="note">ارسال: ' + fmtD(iso2dn(f.sent.date), 'long') + ' — ' + esc(f.sent.how || '') + (f.sent.ref ? ' — شماره‌ی نامه ' + esc(f.sent.ref) : '') + '</p>';
    h += '<div class="fm-sigs" style="grid-template-columns:repeat(' + T.sig.length + ',1fr)">' + T.sig.map(sg => '<div><span class="note">' + esc(sg[1]) + '</span><b>' + esc(safe(() => fmSgName(f, sg[0]), '') || '') + '</b><span class="note fm-sigl">تاریخ و امضا</span></div>').join('') + '</div>';
    h += safe(() => fmEmpBox(T, s), '');
    if (safe(() => fmSigned(f) && f.arc.no, false)) h += '<p class="note" style="margin-top:8px">شماره‌ی بایگانی: ' + esc(f.arc.no) + (f.arc.date ? ' — ' + fmtD(iso2dn(f.arc.date)) : '') + '</p>';
    return '<div class="spp">' + h + '</div>';
  }
  const _pr = fmPrintHtml;
  fmPrintHtml = function (f, s) { if (isSp(f)) { try { return printHtml(f, s); } catch (e) { errLog(e, 'bl2.pr'); } } return _pr.apply(this, arguments); };

  /* ---------- صفحه‌ی «برنامه‌ی مبنا و بازنگری‌ها» ---------- */
  function blGo() { S.ui.chg = Object.assign({}, S.ui.chg, { tab: 'bl', open: null }); S.ui.tlm = 'pc'; S._top = true; go('chg'); }
  ACT['bl2.go'] = () => blGo();
  const spForms = () => [...S.fm.forms.values()].filter(f => f.pid === S.P.id && f.tp === TP).sort((a, b) => (b.subAt || b.at || 0) - (a.subAt || a.at || 0));
  function spNew(kind, chg) { if (!S.P) return; NEXT = { kind, chg }; S.ui.fm.G = null; S.ui.spRet = true; ACT['fm.new']({ dataset: { tp: TP } }); S._tlgo = true; try { go('frm'); } finally { S._tlgo = false; } }
  ACT['bl2.new'] = el => spNew(el.dataset.k || null, el.dataset.c ? [el.dataset.c] : null);
  ACT['bl2.open'] = el => { S.ui.spRet = true; ACT['fm.open']({ dataset: { key: el.dataset.key } }); S._tlgo = true; try { go('frm'); } finally { S._tlgo = false; } };
  function steps(B, pend) {
    const cur = !B ? (pend ? 3 : 1) : 5, L = [['تهیه و کنترل برنامه', 'WBS، روابط، تقویم، کیفیت برنامه (DCMA)'], ['ارسال رسمی به کارفرما', 'فرم «ارسال برنامه»: تأیید داخلی، ثبت ارسال، نامه‌ی همراه، فایل XER'], ['پاسخ کارفرما', 'کد ۱ و ۲ تأیید؛ کد ۳ اصلاح و ارسال مجدد'], ['ثبت برنامه‌ی مبنا', 'Rev.0 برای برنامه‌ی پایه؛ معادل Maintain و Assign Baselines در P6'], ['به‌روزرسانی و بازنگری', 'به‌روزرسانی دوره‌ای بدون تغییر مبنا؛ بازنگری با دلیل و مستند و تأیید دوباره']];
    return '<div class="bl2-steps mb12">' + L.map((x, i) => '<div class="' + (i + 1 < cur ? 'ok' : i + 1 === cur ? 'on' : '') + '"><b>' + dg(i + 1) + '</b><span>' + esc(x[0]) + '</span><small>' + esc(x[1]) + '</small></div>').join('') + '</div>';
  }
  function page() {
    const P = S.P, R = S.R, B = blGet(), a = adm(), F = spForms(), D = B ? structDiff(B) : null;
    const st = f => safe(() => fmStatus(f), { st: 'draft' }), pend = F.find(f => kindOf(f) !== 'upd' && ['sent', 'late'].includes(st(f).st) && !regOf(f.by + '|' + f.id));
    const fcEnd = R.fcEnd != null && isFinite(R.fcEnd) ? R.fcEnd : null, bFin = B ? blFin(B) : null, plFin = R.C[0].ef;
    let h = '<div class="vh"><div><h1>برنامه‌ی مبنا و بازنگری‌ها</h1><p>برنامه‌ی مبنا (Baseline) نسخه‌ی تأییدشده‌ی برنامه است؛ پیشرفت برنامه‌ای، انحراف‌ها و تأخیرها با آن سنجیده می‌شود. برنامه رسماً برای کارفرما ارسال می‌شود، پس از تأیید مبنا می‌شود و هر تغییر بعدی با «بازنگری» و دلیل و مستند دوباره ارسال و تأیید می‌شود.</p></div><div class="acts">'
      + (a ? '<button class="btn pri" data-act="bl2.new">' + ic('plus', 15) + ' ارسال برنامه به کارفرما</button>' : '') + '<button class="btn" data-act="x.xer">' + ic('dl', 15) + ' خروجی P6</button></div></div>';
    h += steps(B, pend);
    h += '<div class="kpis mb12">'
      + kpi('مبنای جاری', B ? revL(B.rev) : 'ثبت نشده', B ? (B.apr ? (B.apr.deemed ? 'پذیرش ضمنی ' + fmtIso(B.apr.date) : 'تأیید ' + fmtIso(B.apr.date) + (B.apr.ref ? ' — ' + esc(B.apr.ref) : '')) : 'ثبت ' + fmtD(ts2dn(B.at)) + (B.auto ? ' (خودکار)' : '')) : 'پیشرفت برنامه‌ای با برنامه‌ی جاری سنجیده می‌شود', B ? 'ok' : 'warn')
      + kpi('پایان طبق مبنا', bFin != null ? fmtD(bFin) : '—', '')
      + kpi('پایان برنامه‌ی جاری', fmtD(plFin), bFin != null && plFin !== bFin ? dd2(plFin - bFin) + ' روز نسبت به مبنا' : '', bFin != null && plFin > bFin ? 'bad' : '')
      + kpi('پایان پیش‌بینی با پیشرفت', fcEnd != null ? fmtD(fcEnd) : '—', bFin != null && fcEnd != null ? dd2(fcEnd - bFin) + ' روز نسبت به مبنا' : '', bFin != null && fcEnd > bFin ? 'bad' : '')
      + (B ? kpi('تغییر در برنامه نسبت به مبنا', D ? dg(D.n) : '—', D ? (D.n ? 'برای رسمی شدن، بازنگری بفرستید' : 'برنامه همان مبناست') : 'این مبنا امضای ساختار ندارد', D && D.n ? 'warn' : '') : '')
      + '</div>';
    if (P.blAuto) h += '<div class="banner mb12">' + ic('base', 18) + '<div style="flex:1">مبنای خودکار سامانه (' + revL(P.blAuto.rev) + '، ثبت خودکار ' + fmtD(ts2dn(P.blAuto.at)) + ' هنگام اصلاح موتور زمان‌بندی) بایگانی شد، چون هنوز برنامه‌ای به تأیید کارفرما نرسیده بود. پیشرفت برنامه‌ای تا ثبت مبنای تأییدشده با برنامه‌ی جاری سنجیده می‌شود.</div>' + (a && !B ? '<button class="btn sm" data-act="bl2.auto" style="flex:none">بازگرداندن</button>' : '') + '</div>';
    if (!B && !pend) h += '<div class="banner warn mb12">' + ic('warn', 18) + '<div><b>برنامه‌ی مبنا ثبت نشده است.</b> وقتی برنامه آماده است، «ارسال برنامه به کارفرما» را بزنید (نوع: برنامه‌ی پایه). پس از ثبت پاسخ کارفرما (کد ۱ یا ۲) در همان فرم، دکمه‌ی «ثبت مبنای Rev.0» ظاهر می‌شود.</div></div>';
    if (pend) { const s = st(pend); h += '<div class="banner mb12">' + ic('mail', 18) + '<div style="flex:1">' + esc(KIND_S[kindOf(pend)]) + ' ' + ltr(pend.no || '') + ' در ' + fmtIso(pend.sent.date) + ' ارسال شده و ' + (s.st === 'late' ? '<b>مهلت پاسخ کارفرما (' + fmtD(s.due) + ') گذشته است</b>' : 'منتظر پاسخ کارفرماست (مهلت ' + fmtD(s.due) + ')') + '. پاسخ را در همان فرم ثبت کنید.</div><button class="btn sm" data-act="bl2.open" data-key="' + esc(pend.by + '|' + pend.id) + '" style="flex:none">باز کردن</button></div>'; }
    /* تغییرات بعد از مبنا */
    if (B) {
      const ce = chgInWbs();
      if (D && D.n) {
        const rows = D.chg.concat(D.add).slice(0, 40).map(id => { const i = R.idx.get(id), t = P.tasks[i], isAdd = D.add.includes(id); return '<tr><td style="direction:ltr;text-align:right" class="sm">' + esc(id) + '</td><td>' + esc(String(t.name || '').slice(0, 80)) + '</td><td class="sm">' + (isAdd ? 'افزوده' : esc(whatChanged(B, id).join('، '))) + '</td></tr>'; }).concat(D.del.slice(0, 20).map(id => '<tr><td style="direction:ltr;text-align:right" class="sm">' + esc(id) + '</td><td>' + esc(((B.x || {}).nm || {})[id] || id) + '</td><td class="sm">حذف‌شده</td></tr>'));
        const log = (P.schLog || []).filter(x => x.at > B.at).slice(-12).reverse();
        h += '<div class="sheet mb12" style="border-top-color:var(--warn)"><div class="sh"><h3>تغییرات برنامه بعد از مبنای ' + revL(B.rev) + '</h3><span class="xs mut">' + dg(D.chg.length) + ' تغییرکرده، ' + dg(D.add.length) + ' افزوده، ' + dg(D.del.length) + ' حذف‌شده' + (D.glob ? '، تقویم یا شروع پروژه' : '') + '</span><span style="flex:1"></span>' + (a ? '<button class="btn sm pri" data-act="bl2.new" data-k="rev">تهیه‌ی بازنگری ' + revL(nextRev()) + '</button>' : '') + '</div><div class="sb">'
          + '<p class="sm" style="margin-top:0">این تغییرها هنوز در برنامه‌ی مبنا نیستند و پیشرفت برنامه‌ای همچنان با مبنای ' + revL(B.rev) + ' سنجیده می‌شود. برای رسمی شدن، بازنگری را با دلیل و مستند (دستور تغییر، رویداد تأخیر، شرح) برای کارفرما بفرستید.' + (ce.length ? ' ' + dg(ce.length) + ' دستور تغییرِ اعمال‌شده در WBS هم منتظر ورود به مبناست.' : '') + '</p>'
          + '<div class="twrap free" style="max-height:300px"><table class="tbl dense"><thead><tr><th style="width:70px">شناسه</th><th>فعالیت</th><th style="width:240px">چه چیزی</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>'
          + (log.length ? '<div class="xs mut mt8">آخرین ویرایش‌ها: ' + log.map(x => fmtD(ts2dn(x.at)) + ' ' + esc(drName(x.by)) + ': ' + esc(x.w)).join(' — ') + '</div>' : '') + '</div></div>';
      } else if (ce.length && a) h += '<div class="banner mb12">' + ic('edit', 18) + '<div style="flex:1">' + dg(ce.length) + ' دستور تغییرِ تأییدشده در WBS اعمال شده و هنوز در برنامه‌ی مبنا نیست.</div><button class="btn sm" data-act="bl2.new" data-k="rev" style="flex:none">تهیه‌ی بازنگری</button></div>';
    }
    /* دفتر ارسال‌ها */
    const fr = F.map(f => { const s = st(f), sn = (f.sp || {}).snap, rg = regOf(f.by + '|' + f.id); return '<tr><td class="sm" style="direction:ltr;text-align:right">' + esc(f.no || 'پیش‌نویس') + '</td><td>' + esc(KIND_S[kindOf(f)]) + (kindOf(f) === 'rev' && sn ? ' ' + revL(sn.k.nextRev) : '') + '</td><td class="nw sm">' + (sn ? fmtIso(sn.dd) : '—') + '</td><td class="nw sm">' + (f.sent ? fmtIso(f.sent.date) : '—') + '</td><td>' + fmChip(s.st, f) + (s.r ? '<div class="xs">' + esc((FM_CODE[s.r.code] || '').split(' — ')[0]) + ' — ' + fmtIso(s.r.date) + '</div>' : '') + '</td><td>' + (rg ? '<span class="chip done"><i></i>' + revL(rg.rev) + '</span>' : '—') + '</td><td><button class="btn sm" data-act="bl2.open" data-key="' + esc(f.by + '|' + f.id) + '">باز کردن</button></td></tr>'; }).join('');
    h += '<div class="sheet mb12"><div class="sh"><h3>ارسال‌های برنامه به کارفرما</h3>' + (a ? '<span style="flex:1"></span><button class="btn sm" data-act="bl2.new" data-k="upd">' + ic('plus', 13) + ' به‌روزرسانی دوره‌ای</button>' : '') + '</div><div class="sb p0"><div class="twrap free"><table class="tbl dense"><thead><tr><th style="width:190px">شماره</th><th style="width:130px">نوع</th><th style="width:96px">تاریخ داده</th><th style="width:96px">ارسال</th><th>وضعیت و پاسخ</th><th style="width:90px">مبنا</th><th style="width:90px"></th></tr></thead><tbody>' + (fr || '<tr><td colspan="7" class="empty">هنوز برنامه‌ای ارسال نشده است.</td></tr>') + '</tbody></table></div></div></div>';
    /* نسخه‌های مبنا */
    const list = [B].concat(bls().slice().sort((x, y) => (y.rev || 0) - (x.rev || 0))).filter(Boolean);
    const apL = b => b.apr ? (b.apr.deemed ? 'پذیرش ضمنی — ' + fmtIso(b.apr.date) + (b.apr.note ? ' — ' + esc(b.apr.note) : '') : esc((FM_CODE[b.apr.code] || 'تأیید').split(' — ')[0]) + ' — ' + fmtIso(b.apr.date) + (b.apr.ref ? ' — ' + esc(b.apr.ref) : '')) : b.auto ? 'ثبت خودکار سامانه' : '—';
    const vr = list.map(b => { const isCur = b === B; return '<tr ' + (isCur ? 'style="background:var(--brand-soft)"' : b.reverted ? 'style="opacity:.6"' : '') + '><td class="nw"><b>' + revL(b.rev) + '</b>' + (isCur ? ' <span class="chip done"><i></i>جاری</span>' : b.reverted ? ' <span class="chip notstarted"><i></i>برگشت‌خورده</span>' : '') + '</td><td class="nw sm">' + fmtD(ts2dn(b.at)) + '</td><td class="sm">' + apL(b) + '</td><td class="sm">' + (b.src && b.src.no ? ltr(b.src.no) : b.src && b.src.man ? 'ثبت استثنایی' : '—') + '</td><td class="sm">' + esc(b.reason || '') + '</td><td class="nw">' + (blFin(b) != null ? fmtD(blFin(b)) : '—') + '</td><td>' + (!isCur && !b.reverted && a && B ? '<button class="btn sm" data-act="bl.restore" data-rev="' + (b.rev || 0) + '">بازگشت به این نسخه</button>' : '') + '</td></tr>'; }).join('');
    h += '<div class="sheet mb12"><div class="sh"><h3>نسخه‌های برنامه‌ی مبنا</h3></div><div class="sb p0"><div class="twrap free"><table class="tbl dense"><thead><tr><th style="width:120px">نسخه</th><th style="width:90px">ثبت</th><th style="width:220px">تأیید</th><th style="width:170px">سند ارسال</th><th>شرح</th><th style="width:90px">پایان</th><th style="width:150px"></th></tr></thead><tbody>' + (vr || '<tr><td colspan="7" class="empty">هنوز مبنایی ثبت نشده است.</td></tr>') + '</tbody></table></div></div></div>';
    h += safe(() => blCmpHtml(), '');
    /* ثبت استثنایی */
    if (a) h += '<details class="sheet mb12"><summary class="sh" style="cursor:pointer;list-style:none"><h3>ثبت استثنایی مبنا (تأییدی که بیرون از سامانه گرفته شده)</h3></summary><div class="sb"><p class="sm" style="margin-top:0">فقط وقتی کارفرما برنامه را با نامه تأیید کرده ولی ارسال آن در سامانه ثبت نشده است. برنامه‌ی فعلی ' + (B ? 'به‌عنوان بازنگری ' + revL(nextRev()) + ' (به‌روزشده تا تاریخ داده)' : 'به‌عنوان برنامه‌ی پایه ' + revL(0) + ' (بدون پیشرفت)') + ' ثبت می‌شود. روال عادی، ارسال با فرم و ثبت پاسخ کارفرما در همان فرم است.</p><div class="grid g3">'
      + fld('شماره‌ی نامه‌ی تأیید کارفرما', '<input type="text" id="blmRef">') + fld('تاریخ نامه', dpInput(dn2iso(S.asOf), 'id="blmDate"')) + fld('توضیح', '<input type="text" id="blmNote" placeholder="مثلاً: برنامه‌ی ارسالی با نامه‌ی … تأیید شد">') + '</div><div class="acts mt8"><button class="btn" data-act="bl2.man">ثبت مبنای ' + revL(nextRev()) + '</button></div></div></details>';
    h += '<p class="hint">پیشرفت برنامه‌ای، منحنی S، SPI، نقاط عطف و تأخیرها با مبنای جاری سنجیده می‌شوند و نسخه‌های قبلی برای مقایسه و مستندسازی ادعا می‌مانند. «بازگشت به این نسخه» مبنا را به آن نسخه برمی‌گرداند؛ هیچ نسخه‌ای پاک نمی‌شود. مهلت بررسی پیش‌فرض کارفرما ۲۱ روز است (FIDIC 2017، بند 8.3) و در تنظیمات فرم‌ها برای هر پروژه قابل تغییر است.</p>'
      + ((P.blLog || []).length ? '<p class="xs mut">سابقه: ' + P.blLog.slice(-6).reverse().map(x => fmtD(ts2dn(x.at)) + ' ' + esc(x.what) + ' (' + esc(drName(x.by)) + ')').join(' — ') + '</p>' : '');
    return '<div class="bl2">' + h + '</div>';
  }
  ACT['bl2.man'] = async () => {
    if (!adm()) return; const ref = (($('#blmRef') || {}).value || '').trim(), date = ($('#blmDate') || {}).dataset ? $('#blmDate').dataset.v : '', note = (($('#blmNote') || {}).value || '').trim();
    if (!ref || !date) return toast('شماره و تاریخ نامه‌ی تأیید کارفرما را وارد کنید', 'bad');
    const B = blGet(), kind = B ? 'rev' : 'base', f = { tp: TP, f: { kind: KIND[kind], lv: LV_OPTS[0] } }, sn = snapBuild(f), rev = nextRev();
    if (!(await confirmDlg('برنامه‌ی فعلی (تاریخ داده ' + fmtIso(sn.dd) + '، پایان ' + fmtD(sn.k.fin) + ') به‌عنوان مبنای ' + revL(rev) + ' با تأیید نامه‌ی ' + esc(ref) + ' ثبت شود؟', { ok: 'ثبت مبنا' }))) return;
    register({ snap: sn, kind, chg: chgOfSnap(sn, []), src: { man: 1 }, apr: { code: 1, date, ref, note }, reason: (kind === 'base' ? 'برنامه‌ی پایه' : 'بازنگری') + ' — ثبت استثنایی با نامه‌ی ' + ref + (note ? ' — ' + note : '') });
    toast('مبنای ' + revL(rev) + ' ثبت شد', 'ok');
  };
  /* صفحه جای سربرگ «نسخه‌های برنامه‌ی مبنا» در مدیریت تغییرات را می‌گیرد */
  viewFilter('chg', h => (S.P && S.R && S.ui.chg && S.ui.chg.tab === 'bl' && !S.ui.chg.open) ? safe(page, h) : h.replace('>نسخه‌های برنامه‌ی مبنا</button>', '>برنامه‌ی مبنا و بازنگری‌ها</button>'));

  /* ---------- نوار وضعیت مبنا در WBS و گانت ---------- */
  function strip() {
    const P = S.P; if (!P || !S.R || (P.info && P.info.kind === 'office')) return '';
    const B = blGet(), F = safe(spForms, []), st = f => safe(() => fmStatus(f), { st: 'draft' }), pend = F.find(f => kindOf(f) !== 'upd' && ['sent', 'late'].includes(st(f).st) && !regOf(f.by + '|' + f.id));
    if (!B) return '<div class="bl2-strip warn">' + ic('base', 15) + '<span><b>برنامه‌ی مبنا ثبت نشده است</b> — پیشرفت برنامه‌ای با برنامه‌ی جاری سنجیده می‌شود.' + (pend ? ' ' + esc(KIND_S[kindOf(pend)]) + ' ' + ltr(pend.no || '') + ' در ' + fmtIso(pend.sent.date) + ' ارسال شده و ' + (st(pend).st === 'late' ? 'مهلت پاسخ گذشته است.' : 'منتظر پاسخ کارفرماست.') : '') + '</span><button class="btn sm" data-act="bl2.go">برنامه‌ی مبنا و بازنگری‌ها</button></div>';
    const D = structDiff(B), n = D ? D.n : 0;
    return '<div class="bl2-strip' + (n ? ' warn' : '') + '">' + ic('base', 15) + '<span><b>مبنا: ' + revL(B.rev) + '</b>' + (B.apr ? (B.apr.deemed ? ' — پذیرش ضمنی ' : ' — تأیید ') + fmtIso(B.apr.date) : '') + ' — پایان طبق مبنا ' + fmtD(blFin(B)) + (n ? '؛ <b>' + dg(n) + ' تغییر در برنامه نسبت به مبنا</b> — تا ارسال و تأیید بازنگری، رسمی نیست.' : '') + (pend ? ' ' + esc(KIND_S[kindOf(pend)]) + ' ' + ltr(pend.no || '') + ' منتظر پاسخ کارفرماست.' : '') + '</span><button class="btn sm" data-act="bl2.go">' + (n ? 'تهیه‌ی بازنگری' : 'مبنا و بازنگری‌ها') + '</button></div>';
  }
  ['wbs', 'gantt'].forEach(v => { if (VIEWS[v]) viewFilter(v, h => S.P && S.R ? safe(strip, '') + h : h); });

  /* ---------- مسیرهای قدیمیِ ثبت مستقیم مبنا ---------- */
  const redirect = () => { blGo(); toast('برنامه‌ی مبنا با ارسال برنامه به کارفرما و ثبت تأیید او در همان فرم ثبت می‌شود', 'warn'); };
  ACT['base.save'] = redirect; ACT['base.del'] = redirect; ACT['bl.rev'] = redirect;
  const _sg = setGoal;
  setGoal = function () {
    let h = _sg.apply(this, arguments);
    try {
      const a = h.indexOf('<div class="sheet"><div class="sh"><h3>برنامه‌ی مبنا (Baseline)</h3>'), z = h.indexOf('<div class="sheet"><div class="sh"><h3>اهداف زمانی قرارداد</h3>');
      if (a >= 0 && z > a) {
        const B = blGet();
        const box = '<div class="sheet"><div class="sh"><h3>برنامه‌ی مبنا (Baseline)</h3></div><div class="sb"><p style="margin-top:0" class="mut">' + (B ? 'مبنای جاری <b>' + revL(B.rev) + '</b>' + (B.apr ? (B.apr.deemed ? '، پذیرش ضمنی ' : '، تأیید کارفرما ') + fmtIso(B.apr.date) : '، ثبت ' + fmtD(ts2dn(B.at))) + '. پیشرفت برنامه‌ای، منحنی S و گانت با آن سنجیده می‌شود.' : 'هنوز برنامه‌ی مبنا ثبت نشده؛ «برنامه‌ای» همان برنامه‌ی جاری است.') + ' ثبت و بازنگری مبنا با ارسال برنامه به کارفرما و ثبت تأیید او انجام می‌شود.</p><div class="row wrap"><button class="btn pri" data-act="bl2.go">' + ic('base', 16) + ' برنامه‌ی مبنا و بازنگری‌ها</button></div></div></div>\n    ';
        h = h.slice(0, a) + box + h.slice(z);
      }
    } catch (e) { errLog(e, 'bl2.goal'); }
    return h;
  };
  /* پیام‌های «در WBS مبنا را ثبت کنید» */
  const OLD = /در «برنامه \(WBS\)» برنامه‌ی مبنا را ثبت کنید\./g, NEW = 'مبنا پس از ارسال برنامه به کارفرما و تأیید او در <a href="#" data-act="bl2.go">برنامه‌ی مبنا و بازنگری‌ها</a> ثبت می‌شود.';
  ['pmView', 'pmModelFin'].forEach(n => { try { const f0 = window[n]; if (typeof f0 === 'function') window[n] = function () { const r = f0.apply(this, arguments); return typeof r === 'string' ? r.replace(OLD, NEW) : r; }; } catch (e) { errLog(e, 'bl2.msg'); } });

  /* ---------- دستور تغییرِ تأییدشده: در WBS اعمال می‌شود؛ مبنا فقط با بازنگری ---------- */
  try {
    chgSchedule = function (c, mode) {
      const P = S.P, a = c.apr || {}, days = Math.round(+a.days || 0); if (!days) return null;
      const idx = (c.tasks || []).map(t => taskIndex(t)).filter(i => i >= 0), out = { mode, wbs: Date.now() };
      if (mode === 'ext' && idx.length) { out.ext = idx.map(i => [P.tasks[i].id, +P.tasks[i].d || 0]); idx.forEach(i => { P.tasks[i].d = (+P.tasks[i].d || 0) + days; }); return out; }
      const nums = P.tasks.map(t => +(String(t.id).match(/\d+/) || [0])[0]), nid = 'A' + String(Math.max(0, ...nums) + 1).padStart(3, '0');
      const at = idx.length ? idx.reduce((m, i) => Math.max(m, i), -1) : P.tasks.length - 1, base = P.tasks[at] || P.tasks[P.tasks.length - 1];
      const ins = idx.length ? blockEnd(P, at) : P.tasks.length;
      const tk = mkTask({ id: nid, lvl: base ? Math.max(2, base.lvl) : 2, name: ('اجرای تغییر ' + c.no + ' — ' + (c.title || '')).slice(0, 120), d: days, pr: idx.map(i => ({ id: P.tasks[i].id, t: 'FS', lag: 0 })), it: (c.applied || {}).item || (base ? base.it : ''), resp: 'پیمانکار', ref: a.ref || c.no });
      P.tasks.splice(ins, 0, tk);
      const affIds = new Set(idx.map(i => P.tasks[i >= ins ? i + 1 : i].id));
      out.links = []; P.tasks.forEach(t => { if (t.id !== nid && (t.pr || []).some(p => affIds.has(p.id))) { t.pr = t.pr.concat({ id: nid, t: 'FS', lag: 0 }); out.links.push(t.id); } });
      out.task = nid; out.taskName = tk.name; return out;
    };
    chgPending = function (c) { const a = c.apr || {}, ap = c.applied || {}; return { rev: !!a.rev && !ap.item, cost: !!a.cost && !ap.cbs, days: !!a.days && ap.bl == null && !ap.mode }; };
    const _as = chgApplySec;
    chgApplySec = function (c) {
      return String(_as.apply(this, arguments))
        .replace(/(<b>برنامه:<\/b> تمدید [^<]*? روز در WBS) و برنامه‌ی مبنا (اعمال شود)/, '$1 $2')
        .replace(/<p class="xs mut mt4" style="margin-bottom:0">برنامه‌ی مبنای جدید[\s\S]*?<\/p>/, '<p class="xs mut mt4" style="margin-bottom:0">برنامه‌ی مبنا با «بازنگری برنامه» به‌روز می‌شود: پس از اعمال، بازنگری را با همین دستور تغییر به‌عنوان دلیل برای کارفرما بفرستید؛ با تأیید آن، مبنای تازه ثبت می‌شود.</p>');
    };
    const _fs = chgFlowSec;
    chgFlowSec = function (c) {
      const h = _fs.apply(this, arguments), ap = (c && c.applied) || {};
      if (c && c.st === 'impl' && ap.bl == null && !c.blRev && (ap.mode || ap.task)) return h + (blGet() ? '<div class="banner warn mb12">' + ic('base', 18) + '<div style="flex:1">تمدید در WBS اعمال شده ولی هنوز در برنامه‌ی مبنا نیست؛ پیشرفت برنامه‌ای تا تأیید بازنگری با مبنای ' + revL(blGet().rev) + ' سنجیده می‌شود.</div>' + (adm() ? '<button class="btn sm pri" data-act="bl2.new" data-k="rev" data-c="' + esc(c.id) + '" style="flex:none">تهیه‌ی بازنگری با این تغییر</button>' : '') + '</div>'
        : '<div class="banner mb12">' + ic('base', 18) + '<div style="flex:1">تمدید در WBS اعمال شده است. هنوز برنامه‌ی مبنایی ثبت نشده؛ برنامه‌ی پایه‌ای که بعد از این ارسال و تأیید شود، این تغییر را در بر دارد.</div></div>');
      return h;
    };
  } catch (e) { errLog(e, 'bl2.chg'); }

  /* ---------- دفتر تغییرات برنامه بعد از مبنا (چه کسی، کی، چه چیزی) ---------- */
  try { AU_SKIP.add('schLog'); } catch (e) { /* سابقه‌ی عمومی */ }
  let SL = { P: null, m: null };
  const slMap = P => { const m = new Map(); P.tasks.forEach((t, i) => { if (i > 0) m.set(t.id, { s: sigS(t, false), n: String(t.name || '').slice(0, 50), d: +t.d || 0, pr: prS(t) }); }); return m; };
  function slRecord() {
    const P = S.P; if (!P || !P.tasks) { SL = { P: null, m: null }; return; }
    if (SL.P !== P || !SL.m) { SL = { P, m: slMap(P) }; return; }
    const nm = slMap(P); if (!blGet()) { SL.m = nm; return; }
    const out = [], now = Date.now(), by = S.db.uid || '';
    nm.forEach((v, id) => { const o = SL.m.get(id); if (!o) out.push({ at: now, by, id, w: 'افزودن ' + id + ' ' + v.n }); else if (o.s !== v.s) { const w = []; if (o.n !== v.n) w.push('نام'); if (o.d !== v.d) w.push('مدت ' + dg(o.d) + '←' + dg(v.d)); if (o.pr !== v.pr) w.push('روابط'); if (!w.length) w.push('قید، تقویم یا سطح'); out.push({ at: now, by, id, w: id + ' ' + v.n + ': ' + w.join('، ') }); } });
    SL.m.forEach((o, id) => { if (!nm.has(id)) out.push({ at: now, by, id, w: 'حذف ' + id + ' ' + o.n }); });
    if (out.length) P.schLog = (P.schLog || []).concat(out.slice(0, 50)).slice(-500);
    SL.m = nm;
  }
  try { const c0 = commit; commit = function () { try { slRecord(); } catch (e) { errLog(e, 'bl2.log'); } return c0.apply(this, arguments); }; } catch (e) { errLog(e, 'bl2.cm'); }
  afterRender(() => { if (S.P && SL.P !== S.P) safe(() => { SL = { P: S.P, m: slMap(S.P) }; }); });

  /* ---------- منو: «برنامه‌ی زمان‌بندی ← مبنا و بازنگری‌ها»؛ «تغییرات» فقط دفتر تغییرات ---------- */
  try {
    const M = TL_M.find(m => m.id === 'pc');
    const sch = M && M.items.find(it => it.k === 'sch'), cg = M && M.items.find(it => it.k === 'chg');
    if (sch && sch.vs && !sch.vs.some(e => e.k === 'chg:bl')) { const i = sch.vs.findIndex(e => e.v === 'ms'); sch.vs.splice(i >= 0 ? i + 1 : sch.vs.length, 0, { l: 'برنامه‌ی مبنا و بازنگری‌ها', ls: 'مبنا و بازنگری‌ها', i: 'base', v: 'chg', t: ['bl'], k: 'chg:bl', _m: 'pc' }); }
    if (cg && cg.vs) cg.vs.forEach(e => { if (e.v === 'chg' && !e.t) { e.t = ['reg', 'trend']; e.l = 'مدیریت تغییرات'; e.ls = 'مدیریت تغییرات'; } });
  } catch (e) { errLog(e, 'bl2.menu'); }
  (function () { const rb = roBlock; roBlock = function (kind, key) { if (kind === 'act' && /^(bl2\.(go|open)|sp\.refresh)$/.test(key)) return false; return rb.apply(this, arguments); }; })();

  window.BL2 = { snapBuild, structDiff, curSigs, register, nextRev, regOf, page, strip, spNew, KIND, kindOf, autoArchive, autoMig };

  const css = document.createElement('style');
  css.textContent = '.bl2-strip{display:flex;align-items:center;gap:8px;margin:0 0 10px;padding:7px 10px;border:1px solid var(--line);border-inline-start:3px solid var(--ok);border-radius:var(--r);background:var(--sheet);font-size:12.5px;color:var(--ink2)}.bl2-strip.warn{border-inline-start-color:var(--warn)}.bl2-strip>span{flex:1;min-width:0}.bl2-strip .btn{flex:none}'
    + '.bl2-steps{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}.bl2-steps>div{border:1px solid var(--line);border-radius:var(--r);padding:8px 10px;background:var(--sheet);display:flex;flex-direction:column;gap:2px;min-width:0}.bl2-steps b{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--hover);font-size:12px}.bl2-steps span{font-weight:600;font-size:13px}.bl2-steps small{color:var(--ink3);font-size:11px;line-height:1.6}.bl2-steps .ok b{background:var(--ok);color:#fff}.bl2-steps .on{border-color:var(--brand);box-shadow:0 0 0 1px var(--brand) inset}.bl2-steps .on b{background:var(--brand);color:#fff}'
    + '@media (max-width:900px){.bl2-steps{grid-template-columns:1fr 1fr}}';
  document.head.appendChild(css);
})();

