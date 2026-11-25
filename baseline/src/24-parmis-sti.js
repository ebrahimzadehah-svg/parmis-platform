
/* ====================================================================
   parmis-sti.js — «ورود نفرات موجود»: بارگذاری اولیه‌ی کارکنانی که هم‌اکنون در شرکت مشغول‌اند
   --------------------------------------------------------------------
   • صفحه‌ی «پرسنل و پرونده‌ها ← ورود نفرات موجود» (دفتر مرکزی): ثبت یک‌به‌یک («ثبت و نفر بعدی»)،
     ورود از فایل اکسل (با فایل نمونه) و چسباندن از اکسل — هر دو با پیش‌نمایش پیش از ثبت.
   • فقط «نام» الزامی است. حقوق و قرارداد برای ثبت لازم نیست و بعداً در «قراردادها» یا پرونده‌ی نفر ثبت می‌شود.
   • تکراری‌ها با کد ملی، سپس کد پرسنلی، سپس نام شناخته می‌شوند؛ نفری که در بانک هست تکراری ساخته نمی‌شود
     و پرونده‌اش فقط تکمیل می‌شود (پیش‌فرض: فقط خانه‌های خالی).
   • «پرونده‌ی ناقص»: اطلاعات لازمِ ثبت‌نشده‌ی هر نفر (هویتی، تماس، استخدامی، بیمه و بانک، حقوق)
     در همین صفحه، بانک نفرات و پرونده‌ی نفر؛ فهرست کمبودها در قالب همان فایل نمونه دریافت و پس از تکمیل دوباره وارد می‌شود.
   • نفری که در یک پروژه با همین نام از قبل (بدون اتصال به بانک) تعریف شده، به همان نفر وصل می‌شود:
     نفر تکراری ساخته نمی‌شود و سوابق حضور، گزارش و دستمزدِ همان پروژه دست نمی‌خورد.
   • فرایند استخدام و حقوق و دستمزد تغییری نکرده است.
   داده: همان stf/<id> و stfp/<id> بانک نفرات — src: 'init'، imp: { at, by, via: one|xlsx|paste, f }
   ==================================================================== */
(function () {
  'use strict';
  if (typeof VIEWS === 'undefined' || typeof stfNew !== 'function' || typeof stfPut !== 'function' || typeof stfAssign !== 'function') return;

  const U = () => { const u = (S.ui.sti = S.ui.sti || {}); if (!u.tab) u.tab = 'one'; if (!Array.isArray(u.last)) u.last = []; return u; };
  const today = () => stfToday();
  const nk = s => stfXn(String(s || '').replace(/\s+/g, ' ').trim());
  /* کلید عنوان ستون: بی‌فاصله، «ه‌ی» ← «ه»، بی‌علامت */
  const hk = s => stfXn(String(s == null ? '' : s).replace(/ه‌ی/g, 'ه').replace(/[()[\]{}«»"'.:*؛;،,\-_/\\|#]/g, ''));
  const dig = s => stfXd(s).replace(/\D/g, '');
  const empty = v => v === undefined || v === null || v === '';
  const from0 = () => dn2iso(monthStartDn(monthKey(todayDn())));
  const units = () => S.idx.projects.slice().sort((a, b) => (b.kind === 'office') - (a.kind === 'office'));
  const uLbl = u => (u.kind === 'office' ? 'دفتر مرکزی: ' : '') + (u.name || 'بی‌نام');
  const curAsg = r => (r.asg || []).filter(a => !a.to || a.to >= today());
  const hasAsg = r => curAsg(r).length > 0;
  const noPay = r => !(+r.w > 0) && !(r.pym === 'nd' && +r.ndA > 0);
  const MIL_L = ['پایان خدمت', 'معافیت پزشکی', 'معافیت تحصیلی', 'معافیت کفالت', 'مشمول', 'سایر'];

  /* ---------- پرونده‌ی ناقص ----------
     دید: ۰ همه، ۱ کسی که اطلاعات محرمانه‌ی پرسنل را می‌بیند، ۲ فقط مالی دفتر مرکزی */
  const GAP = [
    ['nid', 'کد ملی', 1, r => !r.nid || !stfNidOk(r.nid)],
    ['fa', 'نام پدر', 1, r => !String(r.fa || '').trim()],
    ['bd', 'تاریخ تولد', 1, r => !r.bd],
    ['shn', 'شماره‌ی شناسنامه', 1, r => !String(r.shn || '').trim()],
    ['mob', 'موبایل', 0, r => !r.mob],
    ['addr', 'نشانی', 1, r => !String(r.addr || '').trim()],
    ['title', 'عنوان شغلی', 0, r => !String(r.title || '').trim()],
    ['hire', 'تاریخ شروع به کار', 0, r => !r.hire],
    ['ct', 'نوع قرارداد', 0, r => !r.ct],
    ['asg', 'محل خدمت', 0, r => !hasAsg(r)],
    ['ins', 'شماره‌ی بیمه', 1, r => !r.noIns && !String(r.ins || '').trim()],
    ['acc', 'شماره‌ی حساب / شبا', 1, r => !String(r.acc || '').trim()],
    ['pay', 'حقوق', 2, noPay]
  ];
  const gapVis = g => g[2] === 0 || (g[2] === 1 ? stfPrivOk() : hrFin());
  function gaps(r) {
    if (!r || (r.st || 'act') === 'left') return [];
    return GAP.filter(g => gapVis(g) && g[3](r)).map(g => ({ k: g[0], n: g[0] === 'nid' && r.nid ? 'کد ملی (نامعتبر)' : g[1] }));
  }
  const chips = (G, max) => { max = max || 5; return G.slice(0, max).map(g => `<span class="chip ${g.k === 'pay' ? 'late' : 'warn'}"><i></i>${esc(g.n)}</span>`).join('') + (G.length > max ? `<span class="xs mut">و ${dg(G.length - max)} مورد دیگر</span>` : ''); };
  const gapChip = G => `<span class="chip warn" title="${esc('ثبت‌نشده: ' + G.map(g => g.n).join('، '))}"><i></i>پرونده ناقص: ${dg(G.length)}</span>`;

  /* ---------- خواندن مقدارها ---------- */
  function pDate(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) {
      if (isNaN(v)) return ''; const y = v.getUTCFullYear(), m = v.getUTCMonth() + 1, d = v.getUTCDate() + (v.getUTCHours() >= 12 ? 1 : 0);
      return y < 1700 ? dn2iso(j2dn(y, m, d)) : dn2iso(ymd2dn(y, m, d));
    }
    const s = stfXd(v).replace(/[‌‏‎\s]/g, '');
    let m = /^(\d{2}|\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(s) || /^(\d{4})(\d{2})(\d{2})$/.exec(s);
    if (!m) { const m2 = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s); if (m2) m = [m2[0], m2[3], m2[2], m2[1]]; }
    if (!m) return '';
    let y = +m[1]; const mo = +m[2], d = +m[3]; if (y < 100) y += y >= 50 ? 1300 : 1400;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    if (y >= 1700) return y > 2200 ? '' : dn2iso(ymd2dn(y, mo, d));
    if (y < 1250 || y > 1500 || (mo > 6 && d > 30)) return '';
    return dn2iso(j2dn(y, mo, d));
  }
  const pNid = v => { let d = dig(v); if (!d) return ''; if (d.length >= 8 && d.length < 10) d = d.padStart(10, '0'); return d; };
  const pMob = v => { let d = dig(v); if (!d) return ''; if (/^0098(9\d{9})$/.test(d)) d = '0' + d.slice(4); else if (/^98(9\d{9})$/.test(d)) d = '0' + d.slice(2); else if (/^9\d{9}$/.test(d)) d = '0' + d; return d; };
  const mRole = t => { const k = hk(t); if (k.length < 2) return ''; const ks = Object.keys(HR_ROLE); return ks.find(x => hk(HR_ROLE[x]) === k) || ks.find(x => { const n = hk(HR_ROLE[x]); return n.includes(k) || k.includes(n); }) || ''; };
  const mCt = t => { const s = hk(t); if (!s) return ''; const k = Object.keys(HR_CT).find(x => hk(HR_CT[x]) === s); if (k) return k; if (/دائم|دايم|رسمی/.test(s)) return 'perm'; if (/پروژه/.test(s)) return 'proj'; if (/موقت|معین/.test(s)) return 'temp'; if (/روزمزد|ساعتی|روزانه/.test(s)) return 'daily'; if (/پیمان/.test(s)) return 'sub'; return ''; };
  const EDU_SYN = [[/دکتر/, 'دکتری'], [/ارشد|فوقلیسانس/, 'کارشناسی ارشد'], [/زیردیپلم|سیکل|ابتدایی|راهنمایی|سواد/, 'زیر دیپلم'], [/فوقدیپلم|کاردانی/, 'کاردانی'], [/لیسانس|کارشناسی/, 'کارشناسی'], [/دیپلم/, 'دیپلم']];
  const mEdu = t => { const s = hk(t); if (!s) return ''; const x = EDU_SYN.find(([re]) => re.test(s)); return x ? x[1] : ''; };
  const mMil = t => { const s = hk(t); if (!s) return ''; if (/پایان/.test(s)) return 'پایان خدمت'; if (/پزشک/.test(s)) return 'معافیت پزشکی'; if (/تحصیل/.test(s)) return 'معافیت تحصیلی'; if (/کفالت/.test(s)) return 'معافیت کفالت'; if (/مشمول/.test(s)) return 'مشمول'; return 'سایر'; };
  const mSx = t => { const s = hk(t); if (!s) return ''; if (/زن|خانم|^f/i.test(s)) return 'f'; if (/مرد|آقا|^m/i.test(s)) return 'm'; return ''; };
  const mMar = t => { const s = hk(t); if (!s) return undefined; if (/متاهل|بله|دارد|^1$/.test(s)) return true; if (/مجرد|خیر|ندارد|^0$/.test(s)) return false; return undefined; };
  function mUnit(t) {
    const s = hk(t); if (!s) return null; const L = units();
    if (/^(دفترمرکزی|دفتر|ستاد|ستادمرکزی|دفترتهران|تهران|مرکزی)$/.test(s)) { const o = L.find(u => u.kind === 'office'); if (o) return o; }
    const x = L.find(u => hk(u.name) === s) || L.find(u => u.code && hk(u.code) === s); if (x) return x;
    if (s.length < 3) return null; const c = L.filter(u => { const n = hk(u.name); return n && (n.includes(s) || s.includes(n)); }); return c.length === 1 ? c[0] : null;
  }
  function mDc(pid, t) { const s = hk(t); if (!s || !pid) return ''; const D = stfDisc(pid), S2 = s.toUpperCase(); const x = D.find(d => hk(d.c).toUpperCase() === S2 || hk(d.n) === s) || D.find(d => hk(d.n).includes(s)); return x ? x.c : ''; }
  function defFrom(r, pid, base) {
    let f = base || from0(); if (r.hire && r.hire > f) f = r.hire;
    const u = stfUnit(pid); if (u && u.kind !== 'office') { const P = stfUnitP(pid), st = P && P.info && P.info.start; if (st && st > f) f = st; }
    return f;
  }

  /* ---------- عنوان ستون‌ها (ترتیب مهم است: اختصاصی‌تر جلوتر) ---------- */
  const XH = [
    ['n', /^(نامونامخانوادگی|نامکامل|نامونامخانوادگیکارمند)$/], ['ln', /^(نامخانوادگی|فامیلی|شهرت)$/], ['fn', /^(نام|نامکوچک)$/], ['fa', /^نامپدر/],
    ['nid', /^(کدملی|شمارهملی)/], ['shn', /^(شمارهشناسنامه|شناسنامه)/], ['idt', /^تاریخصدور/], ['bd', /^تاریختولد/], ['bpl', /^محلتولد/], ['ipl', /^محلصدور/],
    ['sx', /^جنسیت/], ['mar', /^(وضعیتتاهل|تاهل)/], ['kids', /^(تعدادفرزند|تعداداولاد|فرزندان)/],
    ['emn', /^(نامونسبت|نسبت).*اضطراری/], ['emp', /اضطراری/], ['mob', /^(موبایل|تلفنهمراه|شمارهموبایل|شمارهتماس|شمارههمراه|همراه)/], ['tel', /^(تلفنثابت|تلفن|شمارهتلفن|تلفنمنزل)/], ['addr', /^(نشانی|آدرس)/],
    ['edu', /^(مدرکتحصیلی|مدرک|تحصیلات|آخرینمدرک)/], ['fld', /^(رشتهتحصیلی|رشته)/], ['pc', /^(کدپرسنلی|شمارهپرسنلی|کدکارمند|کدکارمندی|کدپرسنل)/],
    ['ro', /^(گروهسمت|گروهشغلی)/], ['title', /^(عنوانشغلی|سمت|شغل|پست|سمتسازمانی)$/],
    ['hire', /^(تاریخشروعبهکار|تاریخشروعبکار|تاریخاستخدام|تاریخشروعهمکاری|شروعبهکار|تاریخورود)/], ['ct', /^(نوعقرارداد|نوعاستخدام)$/],
    ['cs', /^(شروعقرارداد|تاریخشروعقرارداد|تاریخقرارداد)/], ['ce', /^(پایانقرارداد|تاریخپایانقرارداد|اعتبارقرارداد|انقضایقرارداد)/],
    ['from', /^(شروعدرمحلخدمت|تاریخشروعدرمحلخدمت|تاریخاختصاص|شروعدرپروژه)/], ['unit', /^(محلخدمت|پروژه|واحد|محلکار|محلخدمتفعلی)$/], ['dc', /^دیسیپلین/],
    ['insS', /^(بیمه|وضعیتبیمه|مشمولبیمه|مشمول)$/], ['ins', /^(شمارهبیمه|کدبیمه)/], ['bank', /^(بانک|نامبانک)$/], ['acc', /^(شمارهحساب|شبا|شمارهشبا)/],
    ['mil', /^(وضعیتنظاموظیفه|نظاموظیفه|وضعیتخدمت)/], ['note', /^(توضیحات|توضیح|ملاحظات)$/]
  ];
  const SAL = /حقوق|دستمزد|مزد|سنوات|عیدی|پاداش|مزایا|^حق/;
  function hdrMap(H) {
    const map = {}; let sal = false;
    H.forEach((h, c) => { const k = hk(h); if (!k) return; const x = XH.find(([key, re]) => !(key in map) && re.test(k)); if (x) map[x[0]] = c; else if (SAL.test(k)) sal = true; });
    if (!('n' in map) && !('fn' in map) && !('ln' in map)) return null;
    if (Object.keys(map).length < 2 && !('n' in map)) return null;
    return { map, sal };
  }
  /* یک سطر ← نفر؛ g(k) مقدار خام ستون k */
  function pRow(g, i) {
    const s = k => { const v = g(k); return v == null ? '' : v instanceof Date ? v : String(v).replace(/\s+/g, ' ').trim(); };
    const n = String(s('n') || [s('fn'), s('ln')].filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim(); if (!n) return null;
    const o = { i, n, w: [] }; if (/^نمونه/.test(n)) { o.sample = true; return o; }
    const W = t => o.w.push(t);
    const nidR = s('nid'); o.nid = pNid(nidR);
    if (nidR && !o.nid) W('کد ملی خوانده نشد'); else if (o.nid && !/^\d{10}$/.test(o.nid)) W('کد ملی ۱۰ رقم نیست'); else if (o.nid && !stfNidOk(o.nid)) W('کد ملی معتبر نیست (رقم کنترل نمی‌خواند)');
    const D = (k, l) => { const raw = g(k); if (raw == null || raw === '') return ''; const v = pDate(raw); if (!v) W(`${l} «${raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw).trim()}» خوانده نشد`); return v; };
    o.bd = D('bd', 'تاریخ تولد'); o.idt = D('idt', 'تاریخ صدور شناسنامه'); o.hire = D('hire', 'تاریخ شروع به کار'); o.cs = D('cs', 'شروع قرارداد'); o.ce = D('ce', 'پایان قرارداد'); o.from = D('from', 'شروع در محل خدمت');
    if (o.cs && o.ce && o.ce < o.cs) W('پایان قرارداد پیش از شروع آن است');
    o.fa = s('fa'); o.shn = stfXd(s('shn')); o.bpl = s('bpl'); o.ipl = s('ipl'); o.sx = mSx(s('sx')); o.mar = mMar(s('mar'));
    const kd = dig(s('kids')); if (kd !== '') o.kids = Math.min(20, +kd);
    o.mob = pMob(s('mob')); if (o.mob && !/^09\d{9}$/.test(o.mob)) W('موبایل ۱۱ رقمی (۰۹…) نیست');
    o.tel = dig(s('tel')); o.emp = dig(s('emp')); o.emn = s('emn'); o.addr = s('addr');
    const eT = s('edu'); o.edu = mEdu(eT); if (eT && !o.edu) W(`مدرک تحصیلی «${eT}» شناخته نشد`);
    o.fld = s('fld'); o.pc = s('pc') ? pcNorm(s('pc')) : ''; o.title = s('title');
    const rT = s('ro'); o.ro = mRole(rT); if (rT && !o.ro) W(`گروه سمت «${rT}» شناخته نشد؛ از عنوان شغلی حدس زده می‌شود`);
    const cT = s('ct'); o.ct = mCt(cT); if (cT && !o.ct) W(`نوع قرارداد «${cT}» شناخته نشد`);
    o.unitT = s('unit'); o.dcT = s('dc');
    const iS = s('insS'); if (iS) { const h = stfXd(hk(iS)); if (/غیر|ندارد|خیر/.test(h)) o.noIns = true; else if (/720|کمتر/.test(h)) o.i720 = false; }
    o.ins = dig(s('ins')); o.bank = s('bank');
    const aR = g('acc'); o.acc = stfXd(s('acc')).replace(/[\s-]/g, '').toUpperCase(); if (typeof aR === 'number' && dig(aR).length >= 16) W('شماره‌ی حساب/شبا در اکسل عدد ذخیره شده و ممکن است رقم‌های آخرش خراب باشد؛ ستون را «متن» کنید');
    o.mil = mMil(s('mil')); o.note = s('note');
    return o;
  }
  function parseWb(wb) {
    for (const sn of wb.SheetNames) {
      if (/راهنما|فهرست/.test(sn)) continue;
      const ws = wb.Sheets[sn]; if (!ws || !ws['!ref']) continue;
      const rg = XLSX.utils.decode_range(ws['!ref']), lastR = Math.min(rg.e.r, 5000), lastC = Math.min(rg.e.c, 150);
      const cell = (r, c) => { const a = ws[XLSX.utils.encode_cell({ r, c })]; return a ? a.v : undefined; };
      for (let hr = rg.s.r; hr <= Math.min(rg.s.r + 15, lastR); hr++) {
        const H = []; for (let c = rg.s.c; c <= lastC; c++) H[c] = cell(hr, c);
        const hm = hdrMap(H); if (!hm) continue;
        const rows = []; for (let r = hr + 1; r <= lastR; r++) { const o = pRow(k => (k in hm.map) ? cell(r, hm.map[k]) : undefined, r + 1); if (o) rows.push(o); }
        return { sheet: sn, rows, sal: hm.sal };
      }
    }
    return null;
  }
  const PS_ORDER = ['n', 'nid', 'mob', 'title', 'unit', 'hire'];
  function parsePaste(txt) {
    const lines = String(txt || '').split(/\r?\n/).filter(l => l.trim()); if (!lines.length) return null;
    const split = l => (l.includes('\t') ? l.split('\t') : l.split(/[;،,]/)).map(x => x.trim());
    const hm = hdrMap(split(lines[0])), map = hm ? hm.map : {}; if (!hm) PS_ORDER.forEach((k, i) => { map[k] = i; });
    const rows = []; lines.slice(hm ? 1 : 0).forEach((l, j) => { const c = split(l), o = pRow(k => (k in map) ? c[map[k]] : undefined, j + (hm ? 2 : 1)); if (o) rows.push(o); });
    return { sheet: '', rows, sal: !!(hm && hm.sal), hdr: !!hm };
  }

  /* ---------- تطبیق با بانک نفرات (هر بار پیش از نمایش و ثبت) ---------- */
  function resolve(X) {
    const byI = new Map(), byP = new Map(), byN = new Map();
    stfL().forEach(r => { const i = stfDig(r.nid); if (i) byI.set(i, r); const p = pcNorm(r.pc); if (p) byP.set(p, r); const k = nk(r.n); if (k) { if (!byN.has(k)) byN.set(k, []); byN.get(k).push(r); } });
    const sI = new Map(), sP = new Map(), sN = new Map(), pc = new Map();
    const unitP = pid => { if (!pc.has(pid)) { let P = null; try { P = stfUnitP(pid); } catch (e) { P = null; } const m = new Map(); ((P && P.hr && P.hr.people) || []).forEach(p => { if (!p.g && (p.n || '').trim()) { const k = nk(p.n); m.set(k, (m.get(k) || 0) + 1); } }); pc.set(pid, m); } return pc.get(pid); };
    X.rows.forEach((o, j) => {
      o.x = []; o.ex = null; o.dup = null; o.pcDrop = false; o.how = '';
      if (o.sample) { o.st = 'skip'; o.inc = false; return; }
      const kI = /^\d{10}$/.test(o.nid || '') ? o.nid : '', kP = o.pc || '', kN = nk(o.n);
      let d = null;
      if (kI && sI.has(kI)) d = sI.get(kI);
      else if (kP && sP.has(kP)) { const q = X.rows[sP.get(kP)]; if (!(kI && q.nid && q.nid !== kI)) d = sP.get(kP); }
      else if (!kI && sN.has(kN)) d = sN.get(kN);
      if (d != null) { o.st = 'dup'; o.dup = d; o.inc = false; return; }
      if (kI) sI.set(kI, j); if (kP) sP.set(kP, j); if (!sN.has(kN)) sN.set(kN, j);
      let ex = kI ? byI.get(kI) || null : null;
      if (ex) o.how = 'nid';
      if (!ex && kP) { const r = byP.get(kP); if (r && !(kI && r.nid && stfDig(r.nid) !== kI)) { ex = r; o.how = 'pc'; } }
      if (!ex) {
        const all = byN.get(kN) || [], C = all.filter(r => !(kI && r.nid && stfDig(r.nid) !== kI));
        if (C.length === 1) { ex = C[0]; o.how = 'n'; o.x.push('با نام پیدا شد (کد ملی یا کد پرسنلی برای تطبیق نبود)'); }
        else if (C.length > 1) o.x.push(`${dg(C.length)} نفر با همین نام در بانک هست؛ نفر جدید ثبت می‌شود`);
        else if (all.length) o.x.push('هم‌نام با نفری در بانک (کد ملی متفاوت)؛ نفر جدید است');
      }
      o.ex = ex; o.st = ex ? 'upd' : 'new';
      if (kP) { const r = byP.get(kP); if (r && r !== ex) { o.pcDrop = true; o.x.push(`کد پرسنلی ${dg(kP)} برای «${r.n}» ثبت شده؛ کد خودکار داده می‌شود`); } }
      if (ex && (ex.st || 'act') === 'left') o.x.push('در بانک «ترک کار» است؛ وضعیت و محل خدمتش تغییر نمی‌کند');
      let mu = ''; if (o.unitT) { const u = mUnit(o.unitT); if (u) mu = u.id; else o.x.push(`محل خدمت «${o.unitT}» پیدا نشد؛ محل پیش‌فرض گذاشته می‌شود`); }
      o.unit = o.unitU !== undefined ? o.unitU : mu;
      const tu = o.unit || X.defUnit;
      if (o.dcT && tu && !mDc(tu, o.dcT)) o.x.push(`دیسیپلین «${o.dcT}» در «${stfUnitName(tu)}» پیدا نشد؛ پیش‌فرض گذاشته می‌شود`);
      if (tu && !(ex && hasAsg(ex)) && (unitP(tu).get(kN) || 0) === 1) o.x.push(`در «${stfUnitName(tu)}» نفری با همین نام از قبل تعریف شده؛ به همان نفر وصل می‌شود و سوابقش می‌ماند`);
      o.inc = o.incU !== undefined ? o.incU : (X.mode === 'skip' ? !ex : true);
    });
  }

  /* ---------- ساخت رکورد بانک از یک سطر (برای نفر موجود: فقط خانه‌های خالی، مگر حالت «جایگزین») ---------- */
  function buildRec(o, X) {
    const over = X.mode === 'over', ex0 = o.ex ? stfOf(o.ex.id) : null;
    if (o.ex && !ex0) return null; if (ex0 && X.mode === 'skip') return null;
    const r = ex0 ? JSON.parse(JSON.stringify(ex0)) : stfNew({ n: o.n, src: 'init', ro: 'ot' }); r.asg = r.asg || []; let ch = !ex0;
    const put = (k, v) => { if (empty(v)) return; if (ex0 && !over && !empty(r[k])) return; if (String(r[k]) === String(v)) return; r[k] = v; ch = true; };
    if (ex0 && over && o.n && nk(o.n) !== nk(r.n)) { r.n = o.n; ch = true; }
    ['fa', 'nid', 'shn', 'idt', 'bd', 'bpl', 'ipl', 'sx', 'emp', 'emn', 'mob', 'tel', 'addr', 'edu', 'fld', 'title', 'hire', 'ct', 'cs', 'ce', 'ins', 'bank', 'acc', 'mil', 'note'].forEach(k => put(k, o[k]));
    if (o.mar === true) put('mar', true); else if (o.mar === false && over && r.mar) { delete r.mar; ch = true; }
    if (!empty(o.kids)) put('kids', +o.kids);
    if (o.noIns) put('noIns', true); else if (o.i720 === false) put('i720', false);
    if (o.pc && !o.pcDrop && (!ex0 || over || empty(r.pc)) && pcNorm(r.pc) !== o.pc) { r.pc = o.pc; ch = true; }
    if (o.ro) { if ((!ex0 || over || !r.roM) && (r.ro !== o.ro || !r.roM)) { r.ro = o.ro; r.roM = true; if (o.ro !== 'ot') delete r.rod; else if (r.title && !r.rod) r.rod = r.title; ch = true; } }
    else if (r.title && !r.roM && (!ex0 || !ex0.title)) { const g = stfRoleGuess(r.title); if (r.ro !== g) { r.ro = g; ch = true; } if (g === 'ot' && !r.rod) { r.rod = r.title; ch = true; } }
    const unit = o.unit || X.defUnit;
    if (unit && stfUnit(unit) && (r.st || 'act') !== 'left') {
      const cur = curAsg(r);
      if (!cur.some(a => a.pid === unit) && (!cur.length || over)) {
        const res = stfAssign(r, unit, o.from || defFrom(r, unit, X.from), 'tr', '');
        if (!res.dup) { const a = r.asg[r.asg.length - 1], dc = o.dcT ? mDc(unit, o.dcT) : ''; if (dc) a.dc = dc; if (ex0 && r.src !== 'init') r.lnkU = unit; ch = true; }
      }
    }
    if (!ex0) r.imp = { at: Date.now(), by: S.db.uid || '', via: X.via, f: X.fname || '' };
    return ch ? r : null;
  }

  /* ---------- کد پرسنلی خودکار هنگام ذخیره (طبق طراحی کد پرسنلی؛ جداسازی اطلاعات محرمانه آن را جا انداخته بود) ---------- */
  {
    const sp0 = stfPut;
    stfPut = function (r) { try { if (r && !String(r.pc || '').trim() && S.stf && S.stf.st === 'ready') r.pc = pcNextStf(r.id); } catch (e) { errLog(e, 'sti-pc'); } return sp0.apply(this, arguments); };
  }

  /* ---------- اتصال نفر هم‌نامِ تعریف‌شده در پروژه به نفرِ واردشده ---------- */
  const PEND = new Map(); let pBusy = false;
  const applyAdd = (r, add) => {
    Object.keys(add.f || {}).forEach(k => { if (empty(r[k]) || (k === 'wt' && !(+r.w > 0)) || ((k === 'ro' || k === 'rod') && !r.roM)) r[k] = add.f[k]; });
    const a = (r.asg || []).find(x => x.id === add.aid); if (a) { if ('from' in add) { if (add.from) a.from = add.from; else delete a.from; } if (add.dc) a.dc = add.dc; if (add.f && add.f.ro && !r.roM) a.ro = add.f.ro; }
  };
  async function flushPend() {
    if (pBusy || !PEND.size || !stfAdm() || isRO()) return; pBusy = true;
    try {
      for (const [id, add] of [...PEND]) {
        const r0 = stfOf(id); if (!r0) { PEND.delete(id); continue; }
        const r = JSON.parse(JSON.stringify(r0)); applyAdd(r, add); delete r.lnkU;
        try { await stfPut(r); PEND.delete(id); } catch (e) { errLog(e, 'sti-p'); break; }
      }
    } finally { pBusy = false; }
  }
  function link(P) {
    const out = { ch: false, hide: [] }, L = P && P.hr && Array.isArray(P.hr.people) ? P.hr.people : null;
    if (!L || !S.stf || S.stf.st !== 'ready') return out;
    PEND.forEach((add, id) => { const r = S.stf.L.get(id); if (r) applyAdd(r, add); });
    const free = L.filter(p => !p.g && (p.n || '').trim() && !S.stf.L.has(p.id)); if (!free.length) return out;
    const adm = stfAdm() && !isRO();
    S.stf.L.forEach(r => {
      if (!(r.src === 'init' || r.lnkU === P.id)) return;
      const as = (r.asg || []).filter(a => a.pid === P.id); if (!as.length || L.some(x => x.g === r.id || x.id === r.id)) return;
      const k = nk(r.n), C = free.filter(p => !p.g && nk(p.n) === k); if (C.length !== 1) return;
      const p = C[0], pf = (S.hrw && S.hrw.pid === P.id && S.hrw.d && S.hrw.d.pf && S.hrw.d.pf[p.id]) || {};
      if (r.nid && pf.nid && stfDig(pf.nid) !== stfDig(r.nid)) return;
      if (!adm) { out.hide.push(r); return; }   /* تا دفتر مرکزی پروژه را باز کند، نفر تکراری ساخته نشود */
      const f = {};
      if (!String(r.title || '').trim() && p.title) f.title = p.title;
      ['ct', 'cs', 'ce'].forEach(x => { if (!r[x] && p[x]) f[x] = p[x]; });
      if (empty(r.kids) && +p.kids > 0) f.kids = +p.kids;
      if (!(+r.w > 0) && p.wt && p.wt !== (r.wt || 'm')) f.wt = p.wt;
      if (!r.roM && p.ro && p.ro !== r.ro) { f.ro = p.ro; if (p.rod) f.rod = p.rod; }
      const a = as[0], f0 = p.from || p.cs || '', add = { f, aid: a.id };
      if (!f0) add.from = ''; else if (!a.from || f0 < a.from) add.from = f0;
      if (p.dc && (!a.dc || a.dc === stfDc0(P.id))) add.dc = p.dc;
      applyAdd(r, add); delete r.lnkU; p.g = r.id; out.ch = true; PEND.set(r.id, add);
    });
    return out;
  }
  {
    const sy0 = stfSync;
    stfSync = function (P) {
      let R = { ch: false, hide: [] }; try { R = link(P); } catch (e) { errLog(e, 'sti-l'); }
      const keep = R.hide.map(r => [r, r.asg]); keep.forEach(([r, as]) => { r.asg = as.filter(a => !P || a.pid !== P.id); });
      try { return sy0.apply(this, arguments) || R.ch; } finally { keep.forEach(([r, as]) => { r.asg = as; }); if (PEND.size) setTimeout(flushPend, 400); }
    };
  }

  /* ---------- ثبت یک‌به‌یک ---------- */
  function draft() {
    const u = U(); if (!u.f) u.f = {}; const f = u.f;
    if (f.unit === undefined) { const o = orgOff(); f.unit = u.pv && stfUnit(u.pv) ? u.pv : o ? o.id : (S.P ? S.P.id : ''); }
    if (!f.from) { f.from = from0(); f.fromM = false; }
    return f;
  }
  const dcOpts = (pid, cur) => { if (!pid) return '<option value="">—</option>'; const D = stfDisc(pid), d0 = stfDc0(pid); return D.map(d => `<option value="${esc(d.c)}" ${(cur || d0) === d.c ? 'selected' : ''}>${esc(d.n)}</option>`).join(''); };
  function nidHint(v) {
    if (!v) return '<span class="mut3">برای جلوگیری از ثبت تکراری</span>'; const d = pNid(v);
    if (!/^\d{10}$/.test(d)) return '<span class="bad">باید ۱۰ رقم باشد</span>';
    const x = stfL().find(r => stfDig(r.nid) === d); if (x) return `<span class="bad">برای «${esc(x.n)}» ثبت شده است — <a href="#" data-act="sti.open" data-id="${esc(x.id)}">باز کردن پرونده</a></span>`;
    return stfNidOk(d) ? '<span class="ok">معتبر</span>' : '<span class="warn">رقم کنترل نمی‌خواند؛ دوباره بررسی کنید</span>';
  }
  const roGuessLbl = t => 'خودکار از عنوان شغلی' + (String(t || '').trim() ? ' (' + (HR_ROLE[stfRoleGuess(t)] || '') + ')' : '');
  function vOne() {
    const f = draft(), L = units();
    const ti = (k, l, o) => fld(l, `<input type="text" data-ch="sti.f" data-f="${k}" value="${esc(f[k] == null ? '' : f[k])}"${o && o.ltr ? ' style="direction:ltr;text-align:right"' : ''}${o && o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o && o.num ? ' inputmode="numeric"' : ''}${o && o.list ? ` list="${o.list}"` : ''} autocomplete="off">`, (o && o.hint) || '');
    const sel = (k, opts, cur, id) => `<select data-ch="sti.f" data-f="${k}"${id ? ` id="${id}"` : ''}>${opts.map(x => `<option value="${esc(x[0])}" ${String(cur == null ? '' : cur) === String(x[0]) ? 'selected' : ''}>${esc(x[1])}</option>`).join('')}</select>`;
    const titles = [...new Set(stfL().map(r => String(r.title || '').trim()).filter(Boolean))].slice(0, 300);
    const roO = [['', roGuessLbl(f.title)]].concat(Object.keys(HR_ROLE).map(k => [k, HR_ROLE[k]]));
    const ctO = [['', '—']].concat(Object.keys(HR_CT).map(k => [k, HR_CT[k]]));
    const uO = L.map(u => [u.id, uLbl(u)]).concat([['', '— بعداً تعیین می‌شود —']]);
    return `<div class="sheet sti-one"><div class="sh"><h3>ثبت نفر موجود</h3><span class="xs mut">فقط نام لازم است · با Enter در نام، کد ملی، موبایل یا کد پرسنلی: «ثبت و نفر بعدی»</span></div><div class="sb">
      <div class="grid g3">${ti('n', 'نام و نام خانوادگی *', { ph: 'مثلاً علی احمدی' })}${ti('nid', 'کد ملی', { ltr: 1, num: 1, hint: `<span id="stiNidH">${nidHint(f.nid)}</span>` })}${ti('mob', 'موبایل', { ltr: 1, num: 1, ph: '09121234567' })}
        ${ti('title', 'عنوان شغلی', { list: 'stiTL', ph: 'مثلاً سرپرست کارگاه' })}${fld('گروه سمت (گزارش روزانه و اکیپ‌ها)', sel('ro', roO, f.ro || '', 'stiRo'))}${ti('pc', 'کد پرسنلی', { ltr: 1, ph: 'خودکار (' + dg(pcNextStf()) + ')', hint: 'اگر شرکت کد دارد بنویسید' })}
        ${fld('تاریخ شروع به کار در شرکت', dpInput(f.hire || '', 'data-ch="sti.f" data-f="hire" placeholder="—"'), 'مبنای سابقه')}${fld('نوع قرارداد', sel('ct', ctO, f.ct || ''))}${fld('پایان قرارداد فعلی', dpInput(f.ce || '', 'data-ch="sti.f" data-f="ce" placeholder="—"'), 'اختیاری')}</div>
      <h4 class="sti-h">محل خدمت</h4>
      <div class="grid g3">${fld('محل خدمت', sel('unit', uO, f.unit || '', 'stiU'))}${fld('از تاریخ', dpInput(f.from || '', 'data-ch="sti.f" data-f="from"'), 'پیش‌فرض ابتدای ماه جاری، تا کارکرد و حقوق همین ماه کامل حساب شود؛ اگر شروع به کار بعد از آن است، همان تاریخ')}${fld('دیسیپلین در این محل', `<select data-ch="sti.f" data-f="dc" id="stiD">${dcOpts(f.unit, f.dc)}</select>`)}</div>
      <div class="acts mt12"><button class="btn pri" data-act="sti.save" data-arg="next">${ic('check', 15)} ثبت و نفر بعدی</button><button class="btn" data-act="sti.save" data-arg="open">${ic('edit', 15)} ثبت و تکمیل پرونده</button><button class="btn" data-act="sti.full">${ic('file', 15)} فرم کامل پرونده</button></div>
      <p class="hint" style="margin-bottom:0">حقوق، قرارداد، بیمه، حساب بانکی، مشخصات شناسنامه و مدارک برای ثبت لازم نیستند؛ هر وقت اطلاعات رسید در پرونده‌ی نفر تکمیل می‌شوند و تا آن موقع نفر در «پرونده‌های ناقص» دیده می‌شود. نفر از تاریخ بالا در «نفرات»، گزارش روزانه و حضور و غیاب همان محل خدمت می‌آید.</p>
    </div></div><datalist id="stiTL">${titles.map(t => `<option value="${esc(t)}"></option>`).join('')}</datalist>${vLast()}`;
  }
  function vLast() {
    const L = U().last.map(stfOf).filter(Boolean); if (!L.length) return '';
    const rows = L.map(r => { const G = gaps(r), a = curAsg(r); return `<tr><td><b>${esc(r.n || '—')}</b><div class="xs mut3">${r.pc ? 'کد ' + esc(dg(r.pc)) : ''}${r.title ? ' · ' + esc(r.title) : ''}</div></td><td class="sm">${a.length ? esc(a.map(x => stfUnitName(x.pid)).join('، ')) : '<span class="chip warn"><i></i>بدون محل خدمت</span>'}</td><td>${G.length ? `<div class="sti-g">${chips(G, 4)}</div>` : '<span class="chip done"><i></i>کامل</span>'}</td><td class="nw"><button class="btn sm" data-act="sti.open" data-id="${esc(r.id)}">${ic('edit', 13)} تکمیل پرونده</button></td></tr>`; }).join('');
    return `<div class="sheet mt12"><div class="sh"><h3>ثبت‌شده‌های این نوبت (${dg(L.length)})</h3></div><div class="sb p0">${xT([['نام'], ['محل خدمت', 0, 'min-width:160px'], ['موارد ثبت‌نشده'], ['', 0, 'width:130px']], rows)}</div></div>`;
  }
  function readForm() {
    const f = draft();
    document.querySelectorAll('.sti-one [data-ch="sti.f"]').forEach(el => {
      const k = el.dataset.f; if (el.classList.contains('dp') && typeof normDate === 'function' && el.value && !el.dataset.v) { try { normDate(el); } catch (e) { errLog(e, 'sti-d'); } }
      const v = el.classList.contains('dp') ? (el.dataset.v || '') : String(el.value || '').trim();
      if (k === 'from') { if (v && v !== f.from) f.fromM = true; }
      if (v === '') delete f[k]; else f[k] = v;
    });
    if (!f.from) { f.from = from0(); f.fromM = false; }
    return f;
  }
  function fromDraft(f) {
    const n = String(f.n || '').replace(/\s+/g, ' ').trim(), r = stfNew({ n, src: 'init', ro: 'ot' });
    const nid = pNid(f.nid); if (nid) r.nid = nid; const mob = pMob(f.mob); if (mob) r.mob = mob;
    const t = String(f.title || '').trim(); if (t) r.title = t;
    if (f.ro && HR_ROLE[f.ro]) { r.ro = f.ro; r.roM = true; if (f.ro === 'ot' && t) r.rod = t; } else if (t) { r.ro = stfRoleGuess(t); if (r.ro === 'ot') r.rod = t; }
    if (f.pc) r.pc = pcNorm(f.pc); if (f.hire) r.hire = f.hire; if (f.ct && HR_CT[f.ct]) r.ct = f.ct; if (f.ce) r.ce = f.ce;
    if (f.unit && stfUnit(f.unit)) { const res = stfAssign(r, f.unit, f.fromM && f.from ? f.from : defFrom(r, f.unit, f.from), 'tr', ''); if (!res.dup && f.dc) { const a = r.asg[r.asg.length - 1]; if (a) a.dc = f.dc; } }
    r.imp = { at: Date.now(), by: S.db.uid || '', via: 'one', f: '' };
    return r;
  }
  const focusF = k => setTimeout(() => { const e = document.querySelector(`.sti-one [data-f="${k}"]`); if (e) { e.focus(); if (e.select) e.select(); } }, 80);
  CHG['sti.f'] = el => {
    const f = draft(), k = el.dataset.f; let v = el.classList.contains('dp') ? (el.dataset.v || '') : String(el.value || '').trim();
    if (v === '') delete f[k]; else f[k] = v;
    if (k === 'from') { f.fromM = !!v; if (!v) f.from = from0(); }
    if (k === 'nid') { const h = $('#stiNidH'); if (h) h.innerHTML = nidHint(f.nid); }
    if (k === 'title') { const o = document.querySelector('#stiRo option[value=""]'); if (o) o.textContent = roGuessLbl(f.title); }
    if (k === 'unit') { delete f.dc; const d = $('#stiD'); if (d) d.innerHTML = dcOpts(f.unit, ''); }
  };
  let busy1 = false;
  ACT['sti.save'] = async el => {
    if (busy1 || !stfEdOk()) return; if (S.stf.st !== 'ready') return toast('بانک نفرات هنوز بارگذاری نشده؛ چند لحظه بعد دوباره بزنید', 'bad');
    const f = readForm(), n = String(f.n || '').replace(/\s+/g, ' ').trim(), arg = el && el.dataset ? el.dataset.arg : 'next';
    if (!n) { toast('نام و نام خانوادگی را وارد کنید', 'bad'); return focusF('n'); }
    const nid = pNid(f.nid), L = stfL();
    if (f.nid && !/^\d{10}$/.test(nid)) { toast('کد ملی باید ۱۰ رقم باشد (یا خالی بماند)', 'bad'); return focusF('nid'); }
    if (nid) { const d = L.find(r => stfDig(r.nid) === nid); if (d) return modal({ title: 'این نفر در بانک هست', cls: 'mid', body: `<p style="margin-top:0">کد ملی ${dg(nid)} برای <b>${esc(d.n)}</b>${d.pc ? ' (کد پرسنلی ' + dg(d.pc) + ')' : ''} ثبت شده است. به‌جای ثبت دوباره، پرونده‌ی همان نفر را باز و تکمیل کنید.</p>`, foot: `<button class="btn" data-act="modal.close">بستن</button><button class="btn pri" data-act="sti.open" data-id="${esc(d.id)}">باز کردن پرونده</button>` }); }
    if (f.pc) { const p = pcNorm(f.pc), d = L.find(r => pcNorm(r.pc) === p); if (d) { toast(`کد پرسنلی ${dg(p)} برای «${d.n}» ثبت شده است`, 'bad'); return focusF('pc'); } }
    busy1 = true;
    try {
      if (nid && !stfNidOk(nid) && !(await confirmDlg(`کد ملی ${dg(nid)} معتبر نیست (رقم کنترل نمی‌خواند). با همین مقدار ثبت شود؟ بعداً در پرونده قابل اصلاح است.`, { ok: 'ثبت با همین کد' }))) return;
      const k = nk(n), same = L.filter(r => nk(r.n) === k && !(nid && r.nid && stfDig(r.nid) !== nid));
      if (same.length && !(await confirmDlg(`«${esc(same[0].n)}»${same[0].nid ? ' (کد ملی ' + dg(same[0].nid) + ')' : ''}${same[0].pc ? ' با کد پرسنلی ' + dg(same[0].pc) : ''} همین حالا در بانک نفرات هست. اگر همان شخص است، پرونده‌ی موجود را تکمیل کنید. باز هم نفر جدید ثبت شود؟`, { ok: 'ثبت نفر جدید' }))) return;
      const r = fromDraft(f);
      await stfPut(r);
      const u = U(); u.last = [r.id].concat(u.last.filter(x => x !== r.id)).slice(0, 30);
      const G = gaps(stfOf(r.id) || r);
      toast(`«${n}» ثبت شد${G.length ? ' — ثبت‌نشده: ' + G.slice(0, 3).map(g => g.n).join('، ') + (G.length > 3 ? '…' : '') : ''}`, 'ok');
      ['n', 'nid', 'mob', 'title', 'ro', 'pc', 'hire', 'ce'].forEach(x => { delete f[x]; });
      if (arg === 'open') { u.ret = true; ACT['stf.open']({ dataset: { id: r.id } }); return; }
      render(); focusF('n');
    } catch (e) { drErr(e); } finally { busy1 = false; }
  };
  ACT['sti.full'] = () => {
    if (!stfEdOk()) return; const f = readForm(), r = fromDraft(f);
    S.ui.stf.ed = r; S.ui.stf.dirty = true; U().ret = true; go('stf');
    setTimeout(() => { const e = $('#main input[data-f="n"]'); if (e && !e.value) e.focus(); }, 80);
  };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || S.view !== 'sti') return; const t = e.target;
    if (!t || t.tagName !== 'INPUT' || !t.closest || !t.closest('.sti-one') || t.classList.contains('dp') || !['n', 'nid', 'mob', 'pc'].includes(t.dataset.f)) return;
    e.preventDefault(); ACT['sti.save']({ dataset: { arg: 'next' } });
  });

  /* ---------- اکسل و چسباندن: پیش‌نمایش و ثبت ---------- */
  function newX(via, res, fname) { const u = U(), f = draft(); return { via, fname: fname || '', sheet: res.sheet || '', rows: res.rows, sal: !!res.sal, hdr: res.hdr, mode: 'fill', defUnit: f.unit || '', from: from0() }; }
  ACT['sti.xpick'] = () => {
    if (!stfEdOk()) return; const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xls,.csv'; inp.style.display = 'none'; document.body.appendChild(inp);
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      try {
        toast('در حال خواندن فایل…'); await loadXlsxLib(); const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true }), res = parseWb(wb);
        if (!res) return toast('ستون «نام» (یا «نام و نام خانوادگی») در فایل پیدا نشد', 'bad');
        if (!res.rows.length) return toast('سطری زیر عنوان ستون‌ها نیست', 'bad');
        const X = newX('xlsx', res, f.name); resolve(X); const u = U(); u.X = X; u.tab = 'xl'; render();
      } catch (e) { console.error(e); toast((e && e.message) || 'خواندن فایل انجام نشد', 'bad'); }
    };
    inp.click();
  };
  INP['sti.ps'] = el => { U().ps = el.value; };
  ACT['sti.psgo'] = () => {
    if (!stfEdOk()) return; const t = ($('#stiPs') || {}).value || U().ps || ''; U().ps = t;
    const res = parsePaste(t); if (!res || !res.rows.length) return toast('سطری برای خواندن نیست', 'bad');
    const X = newX('paste', res); resolve(X); const u = U(); u.X = X; u.tab = 'ps'; render();
  };
  ACT['sti.xcancel'] = () => { U().X = null; render(); };
  const goN = () => { const X = U().X, e = $('#stiGoN'); if (X && e) e.textContent = dg(X.rows.filter(o => o.inc).length); };
  CHG['sti.xr'] = el => {
    const X = U().X, o = X && X.rows[+el.dataset.k]; if (!o) return;
    if (el.dataset.f === 'inc') { o.inc = !!el.checked; o.incU = o.inc; const tr = el.closest('tr'); if (tr) tr.classList.toggle('off', !o.inc); }
    else if (el.dataset.f === 'unit') { o.unitU = el.value; o.unit = el.value; }
    goN();
  };
  CHG['sti.xall'] = el => { const X = U().X; if (!X) return; X.rows.forEach(o => { if (o.st === 'new' || o.st === 'upd') { o.inc = !!el.checked; o.incU = o.inc; } }); render(); };
  CHG['sti.xo'] = el => { const X = U().X; if (!X) return; const k = el.dataset.f; X[k] = el.classList.contains('dp') ? (el.dataset.v || from0()) : el.value; if (k === 'mode') X.rows.forEach(o => { delete o.incU; }); resolve(X); render(); };
  function vPrev(X) {
    const R = X.rows, L = units(), c = { new: 0, upd: 0, dup: 0, skip: 0 }; let w = 0;
    R.forEach(o => { c[o.st] = (c[o.st] || 0) + 1; if ((o.st === 'new' || o.st === 'upd') && (o.w.length || o.x.length)) w++; });
    const nIn = R.filter(o => o.inc).length;
    const uOpt = (cur, def) => `<option value="" ${!cur ? 'selected' : ''}>${esc(def)}</option>` + L.map(u => `<option value="${u.id}" ${cur === u.id ? 'selected' : ''}>${esc(uLbl(u))}</option>`).join('');
    const opt = `<div class="grid g3 mb8">${fld('محل خدمت سطرهایی که محل ندارند', `<select data-ch="sti.xo" data-f="defUnit">${uOpt(X.defUnit, '— بدون محل خدمت (بعداً) —')}</select>`)}
      ${fld('شروع در محل خدمت (اگر در فایل نیامده)', dpInput(X.from, 'data-ch="sti.xo" data-f="from"'), 'پیش‌فرض ابتدای ماه جاری؛ اگر شروع به کار بعد از آن است، همان تاریخ')}
      ${fld('نفراتی که در بانک هستند', `<select data-ch="sti.xo" data-f="mode"><option value="fill" ${X.mode === 'fill' ? 'selected' : ''}>فقط خانه‌های خالی پرونده پر شود (پیشنهادی)</option><option value="over" ${X.mode === 'over' ? 'selected' : ''}>اطلاعات فایل جایگزین شود</option><option value="skip" ${X.mode === 'skip' ? 'selected' : ''}>کنار گذاشته شوند</option></select>`)}</div>`;
    const notes = [];
    if (X.sal) notes.push('ستون‌های حقوق و مزایای فایل در این مرحله وارد نمی‌شوند؛ حقوق بعداً در «قراردادها» ثبت می‌شود.');
    if (!stfPrivOk()) notes.push('اجازه‌ی ذخیره‌ی اطلاعات محرمانه (کد ملی، شناسنامه، حساب و نشانی) را ندارید؛ این ستون‌ها ذخیره نمی‌شوند.');
    if (X.via === 'paste' && !X.hdr) notes.push('سطر اول عنوان ستون نبود؛ ترتیب ستون‌ها این فرض شد: نام و نام خانوادگی، کد ملی، موبایل، عنوان شغلی، محل خدمت، تاریخ شروع به کار.');
    const stC = o => o.st === 'new' ? '<span class="chip done"><i></i>جدید</span>' : o.st === 'upd' ? `<span class="chip prog"><i></i>${X.mode === 'skip' ? 'در بانک هست' : 'تکمیل پرونده‌ی موجود'}</span><div class="xs mut3">${esc(o.ex.n)}${o.ex.pc ? ' · ' + esc(dg(o.ex.pc)) : ''}</div>` : o.st === 'dup' ? `<span class="chip"><i></i>تکراری (سطر ${dg(R[o.dup].i)})</span>` : '<span class="chip"><i></i>سطر نمونه</span>';
    const def = X.defUnit ? 'پیش‌فرض: ' + stfUnitName(X.defUnit) : 'بدون محل خدمت';
    const rows = R.slice(0, 600).map((o, j) => { const ok = o.st === 'new' || o.st === 'upd'; return `<tr class="${o.inc ? '' : 'off'}"><td style="text-align:center"><input type="checkbox" data-ch="sti.xr" data-k="${j}" data-f="inc" ${o.inc ? 'checked' : ''} ${ok ? '' : 'disabled'} aria-label="ثبت این سطر"></td><td class="num xs mut3">${dg(o.i)}</td><td><b>${esc(o.n)}</b>${o.title ? `<div class="xs mut3">${esc(o.title)}</div>` : ''}</td><td class="sm" style="direction:ltr;text-align:right">${o.nid ? esc(dg(o.nid)) : '—'}</td><td>${!ok ? '' : o.st === 'upd' && X.mode !== 'over' && hasAsg(o.ex) ? `<span class="sm">${esc(curAsg(o.ex).map(a => stfUnitName(a.pid)).join('، '))}</span><div class="xs mut3">محل خدمت فعلی؛ تغییر نمی‌کند</div>` : `<select class="cell" data-ch="sti.xr" data-k="${j}" data-f="unit">${uOpt(o.unit, '— ' + def + ' —')}</select>`}</td><td>${stC(o)}</td><td>${o.w.concat(o.x).map(t => `<div class="sti-w">• ${esc(t)}</div>`).join('')}</td></tr>`; }).join('');
    const head = [[`<input type="checkbox" data-ch="sti.xall" aria-label="انتخاب همه" ${nIn ? 'checked' : ''}>`, 0, 'width:34px'], ['سطر', 1, 'width:50px'], ['نام و عنوان شغلی', 0, 'min-width:170px'], ['کد ملی', 0, 'width:110px'], ['محل خدمت', 0, 'min-width:210px'], ['وضعیت', 0, 'min-width:140px'], ['هشدار و توضیح', 0, 'min-width:240px']];
    const sum = `<span class="chip done"><i></i>جدید: ${dg(c.new)}</span><span class="chip prog"><i></i>در بانک هست: ${dg(c.upd)}</span>${c.dup ? `<span class="chip"><i></i>تکراری در فایل: ${dg(c.dup)}</span>` : ''}${w ? `<span class="chip warn"><i></i>با هشدار: ${dg(w)}</span>` : ''}`;
    return `<div class="sheet"><div class="sh"><h3>پیش‌نمایش ${X.via === 'xlsx' ? `فایل «${esc(X.fname)}»${X.sheet ? ` — برگه‌ی «${esc(X.sheet)}»` : ''}` : 'فهرست چسبانده‌شده'}</h3><span class="grow"></span><button class="btn sm" data-act="sti.xcancel">انصراف</button></div><div class="sb">
      <div class="row gap4 mb8" style="flex-wrap:wrap">${sum}</div>${notes.map(t => `<div class="banner mb8">${ic('info', 16)}<div class="sm">${t}</div></div>`).join('')}${opt}
      ${xT(head, rows, 'سطری نیست', 'sti-pv')}${R.length > 600 ? `<p class="hint">فقط ۶۰۰ سطر اول نمایش داده شده؛ همه‌ی ${dg(R.length)} سطر بررسی و ثبت می‌شوند.</p>` : ''}
      <div class="acts mt12"><button class="btn pri" data-act="sti.xgo">${ic('check', 15)} ثبت <span id="stiGoN">${dg(nIn)}</span> نفر</button><button class="btn" data-act="sti.xcancel">انصراف</button></div>
      <p class="hint" style="margin-bottom:0">نفر جدید با کد پرسنلی خودکار (یا کد فایل) ساخته می‌شود و از تاریخ شروع در «نفرات» محل خدمتش می‌آید. نفری که در بانک هست تکراری ساخته نمی‌شود؛ پرونده‌اش طبق گزینه‌ی بالا تکمیل می‌شود و محل خدمت فعلی‌اش جابه‌جا نمی‌شود (مگر با «جایگزین»).</p></div></div>`;
  }
  ACT['sti.xgo'] = async () => {
    const u = U(), X = u.X; if (!X || !stfEdOk() || X.busy) return; if (S.stf.st !== 'ready') return toast('بانک نفرات هنوز بارگذاری نشده', 'bad');
    resolve(X); const L = X.rows.filter(o => o.inc); if (!L.length) return toast('سطری برای ثبت انتخاب نشده', 'bad');
    X.busy = true; modal({ title: 'ثبت نفرات', cls: 'mid', sticky: true, body: `<p style="margin:0">در حال ثبت… <b id="stiProg">۰</b> از ${dg(L.length)}</p><p class="hint">تا پایان، این صفحه را نبندید.</p>` });
    const res = { n: 0, u: 0, s: 0, err: 0, ids: [] }; let k = 0, fatal = null;
    try {
      for (const o of L) {
        k++; const e = $('#stiProg'); if (e) e.textContent = dg(k);
        const r = buildRec(o, X); if (!r) { res.s++; continue; }
        try { await stfPut(r); res.ids.push(r.id); if (o.ex) res.u++; else res.n++; }
        catch (er) { res.err++; errLog(er, 'sti-x'); if (res.err >= 3) { fatal = er; break; } }
      }
    } finally { X.busy = false; closeModal(); }
    if (fatal) drErr(fatal);
    u.last = res.ids.concat(u.last.filter(id => !res.ids.includes(id))).slice(0, 30);
    if (!res.err) u.X = null; else resolve(X);
    const G = res.ids.map(stfOf).filter(r => r && gaps(r).length).length;
    modal({ title: 'نتیجه‌ی ورود نفرات', cls: 'mid', body: `<p style="margin-top:0">${dg(res.n)} نفر جدید ثبت و ${dg(res.u)} پرونده‌ی موجود تکمیل شد${res.s ? `؛ ${dg(res.s)} سطر تغییری نداشت` : ''}.${res.err ? ` <b class="bad">${dg(res.err)} سطر ذخیره نشد</b>؛ پیش‌نمایش باز مانده است — دوباره «ثبت» بزنید (سطرهای ثبت‌شده تکراری نمی‌شوند).` : ''}</p>${G ? `<p>پرونده‌ی ${dg(G)} نفر از این‌ها ناقص است؛ از «پرونده‌های ناقص» یکی‌یکی تکمیل کنید، یا فهرست را به اکسل بگیرید، خانه‌های خالی را پر کنید و دوباره وارد کنید.</p>` : ''}`, foot: `${G ? '<button class="btn pri" data-act="sti.tab" data-arg="inc">پرونده‌های ناقص</button>' : ''}<button class="btn" data-act="modal.close">بستن</button>` });
    render();
  };

  /* ---------- فایل نمونه و فهرست تکمیل ---------- */
  const TPL = [
    ['نام', 'fn', 'نمونه: علی', 12, 'الزامی. یا به‌جای «نام» و «نام خانوادگی» یک ستون «نام و نام خانوادگی» بگذارید. سطرهایی که با «نمونه» شروع می‌شوند وارد نمی‌شوند.'],
    ['نام خانوادگی', 'ln', 'احمدی', 16, ''],
    ['کد ملی', 'nid', '0012345679', 13, '۱۰ رقم؛ اگر صفرهای اول در اکسل افتاده باشد، خودکار اصلاح می‌شود. نفری که کد ملی‌اش در بانک هست، تکراری ساخته نمی‌شود.'],
    ['موبایل', 'mob', '09121234567', 13, ''],
    ['عنوان شغلی', 'title', 'سرپرست کارگاه', 18, 'گروه سمت (برای گزارش روزانه و اکیپ‌ها) از همین عنوان حدس زده می‌شود.'],
    ['محل خدمت', 'unit', '@unit', 28, 'نام پروژه مثل برگه‌ی «فهرست‌ها»، یا «دفتر مرکزی». خالی = محلی که هنگام ورود انتخاب می‌کنید.'],
    ['تاریخ شروع به کار', 'hire', '1398/05/12', 15, 'تاریخ شمسی شروع همکاری در شرکت (مبنای سابقه).'],
    ['نوع قرارداد', 'ct', 'موقت', 12, ''],
    ['کد پرسنلی', 'pc', '', 11, 'اگر شرکت کد دارد بنویسید؛ خالی = خودکار.'],
    ['نام پدر', 'fa', 'محمد', 12, ''],
    ['شماره شناسنامه', 'shn', '1234', 13, ''],
    ['تاریخ تولد', 'bd', '1365/02/20', 12, ''],
    ['محل تولد', 'bpl', 'تهران', 12, ''],
    ['جنسیت', 'sx', 'مرد', 8, 'مرد / زن'],
    ['وضعیت تأهل', 'mar', 'متأهل', 11, 'مجرد / متأهل'],
    ['تعداد فرزند', 'kids', '2', 10, ''],
    ['تلفن ثابت', 'tel', '', 12, ''],
    ['نشانی', 'addr', 'تهران، خیابان آزادی، پلاک ۱۰', 30, ''],
    ['مدرک تحصیلی', 'edu', 'کارشناسی', 13, ''],
    ['رشته تحصیلی', 'fld', 'مهندسی عمران', 16, ''],
    ['گروه سمت', 'ro', '', 14, 'اختیاری؛ خالی = از عنوان شغلی.'],
    ['دیسیپلین', 'dc', '', 12, 'اختیاری؛ نام یا کد دیسیپلین در همان محل خدمت (خالی = عمومی).'],
    ['شروع در محل خدمت', 'from', '', 16, 'اختیاری؛ خالی = تاریخی که هنگام ورود انتخاب می‌کنید (پیش‌فرض ابتدای ماه جاری).'],
    ['شروع قرارداد فعلی', 'cs', '1403/01/01', 15, ''],
    ['پایان قرارداد فعلی', 'ce', '1403/12/29', 15, ''],
    ['بیمه', 'insS', 'مشمول', 10, 'مشمول / غیرمشمول / کمتر از ۷۲۰ روز سابقه'],
    ['شماره بیمه', 'ins', '', 13, ''],
    ['بانک', 'bank', 'ملت', 10, ''],
    ['شماره حساب / شبا', 'acc', 'IR000000000000000000000000', 30, 'ستون را در اکسل «متن» نگه دارید تا رقم‌های شبا خراب نشود.'],
    ['وضعیت نظام وظیفه', 'mil', 'پایان خدمت', 15, ''],
    ['توضیحات', 'note', '', 24, '']
  ];
  const NOTES = ['فقط «نام» الزامی است؛ ستون‌هایی را که ندارید خالی بگذارید یا حذف کنید. ترتیب ستون‌ها مهم نیست، عنوانشان مهم است.', 'تاریخ‌ها شمسی، مثل 1402/05/12 (عدد فارسی یا انگلیسی).', 'حقوق و دستمزد در این فایل نیست؛ پس از ورود، در «قراردادها» یا بخش حقوق پرونده ثبت می‌شود.', 'نفری که با همین کد ملی یا کد پرسنلی در بانک هست، تکراری ساخته نمی‌شود؛ هنگام ورود انتخاب می‌کنید فقط خانه‌های خالی پرونده‌اش پر شود یا اطلاعات فایل جایگزین شود.', 'فایل لیست بیمه یا فهرست پرسنل خودتان را هم می‌توانید بدهید؛ ستون‌هایی که عنوانشان شبیه همین‌هاست خوانده می‌شود.'];
  ACT['sti.tpl'] = async () => {
    const L = units(), pj = L.find(u => u.kind !== 'office'), ex = TPL.map(c => c[2] === '@unit' ? (pj ? pj.name : 'دفتر مرکزی') : c[2]);
    const s1 = { name: 'نفرات', cols: TPL.map(c => c[3]), rows: [TPL.map(c => c[0]), ex] };
    const s2 = { name: 'راهنما', cols: [22, 12, 100], rows: [['ستون', 'الزامی', 'توضیح']].concat(TPL.map(c => [c[0], c[1] === 'fn' ? 'بله' : '', c[4] || ''])).concat([['', '', ''], ['نکته‌ها', '', '']]).concat(NOTES.map(t => ['', '', t])) };
    const cols = [L.map(u => u.kind === 'office' ? 'دفتر مرکزی' : (u.name || '')), Object.values(HR_CT), Object.values(HR_ROLE), STF_EDU.slice(), MIL_L, ['مشمول', 'غیرمشمول', 'کمتر از ۷۲۰ روز سابقه'], ['مرد', 'زن'], ['مجرد', 'متأهل']];
    const n = Math.max(...cols.map(c => c.length)), rows3 = [['محل خدمت', 'نوع قرارداد', 'گروه سمت', 'مدرک تحصیلی', 'وضعیت نظام وظیفه', 'بیمه', 'جنسیت', 'وضعیت تأهل']];
    for (let i = 0; i < n; i++) rows3.push(cols.map(c => c[i] || ''));
    await saveXlsx('فایل نمونه‌ی ورود نفرات موجود', [s1, s2, { name: 'فهرست‌ها', cols: [34, 14, 20, 16, 18, 22, 8, 10], rows: rows3 }]);
  };
  function incList() {
    const u = U(), q = drN(u.q || ''), t = today();
    return stfL().filter(r => (r.st || 'act') !== 'left').map(r => ({ r, G: gaps(r) })).filter(x => x.G.length)
      .filter(x => !u.gap || u.gap === 'all' || x.G.some(g => g.k === u.gap))
      .filter(x => !u.pid || u.pid === 'all' || (u.pid === 'none' ? !hasAsg(x.r) : (x.r.asg || []).some(a => a.pid === u.pid && (!a.to || a.to >= t))))
      .filter(x => !q || drN([x.r.n, x.r.pc, x.r.nid, x.r.title].join(' ')).includes(q))
      .sort((a, b) => b.G.length - a.G.length || (a.r.n || '').localeCompare(b.r.n || '', 'fa'));
  }
  ACT['sti.incx'] = async () => {
    const L = incList(); if (!L.length) return toast('پرونده‌ی ناقصی با این فیلتر نیست', 'ok');
    const fx = iso => iso ? fmtD(iso2dn(iso)) : '', C = TPL.filter(c => c[1] !== 'fn' && c[1] !== 'ln');
    const val = (r, k) => {
      const a = curAsg(r)[0];
      switch (k) {
        case 'unit': return a ? (stfUnitOff(a.pid) ? 'دفتر مرکزی' : stfUnitName(a.pid)) : '';
        case 'dc': return a && a.dc ? ((stfDisc(a.pid).find(d => d.c === a.dc) || {}).n || a.dc) : '';
        case 'hire': case 'bd': case 'cs': case 'ce': return fx(r[k]);
        case 'ct': return HR_CT[r.ct] || '';
        case 'ro': return r.roM ? (HR_ROLE[r.ro] || '') : '';
        case 'sx': return r.sx === 'f' ? 'زن' : r.sx === 'm' ? 'مرد' : '';
        case 'mar': return r.mar ? 'متأهل' : '';
        case 'insS': return r.noIns ? 'غیرمشمول' : r.i720 === false ? 'کمتر از ۷۲۰ روز سابقه' : '';
        case 'from': return '';
        default: return r[k] == null ? '' : String(r[k]);
      }
    };
    const rows = [['نام و نام خانوادگی'].concat(C.map(c => c[0]), ['موارد ثبت‌نشده'])].concat(L.map(({ r, G }) => [r.n || ''].concat(C.map(c => val(r, c[1])), [G.map(g => g.n).join('، ')])));
    await saveXlsx('فهرست تکمیل پرونده‌ی نفرات', [{ name: 'نفرات', cols: [24].concat(C.map(c => c[3]), [40]), rows }]);
    toast('فهرست گرفته شد؛ خانه‌های خالی را پر کنید و همان فایل را در «ورود از فایل اکسل» بدهید', 'ok');
  };

  /* ---------- صفحه ---------- */
  function vXl() {
    const known = TPL.map(c => c[0]).concat(['نام و نام خانوادگی', 'تاریخ صدور شناسنامه', 'تماس اضطراری']).join('، ');
    return `<div class="sheet"><div class="sh"><h3>ورود از فایل اکسل</h3></div><div class="sb"><ol class="sti-steps">
      <li><b>فایل نمونه را بگیرید</b> یا فهرست فعلی پرسنل شرکت (مثلاً فایل لیست بیمه) را آماده کنید؛ ستون‌ها با عنوانشان شناخته می‌شوند و ترتیب مهم نیست. <button class="btn sm" data-act="sti.tpl">${ic('dl', 13)} فایل نمونه</button></li>
      <li><b>فقط «نام» الزامی است.</b> کد ملی برای جلوگیری از ثبت تکراری مهم است. ستون‌های حقوق در این مرحله وارد نمی‌شوند.</li>
      <li><b>فایل را بدهید</b>؛ پیش از ثبت، پیش‌نمایش با «جدید / در بانک هست / تکراری» و هشدارهای هر سطر نشان داده می‌شود. <button class="btn pri sm" data-act="sti.xpick">${ic('ul', 13)} انتخاب فایل اکسل…</button></li></ol>
      <p class="hint" style="margin-bottom:0">ستون‌های شناخته‌شده: ${esc(known)}.</p></div></div>`;
  }
  function vPs() {
    return `<div class="sheet"><div class="sh"><h3>چسباندن از اکسل</h3></div><div class="sb">
      <p style="margin-top:0">ستون‌ها را از اکسل کپی و اینجا بچسبانید (هر سطر یک نفر). اگر سطر اول عنوان ستون‌ها باشد (مثل فایل نمونه)، ستون‌ها با عنوانشان شناخته می‌شوند؛ وگرنه ترتیب این است: <b>نام و نام خانوادگی، کد ملی، موبایل، عنوان شغلی، محل خدمت، تاریخ شروع به کار</b> (هر کدام را که ندارید خالی بگذارید).</p>
      <div class="fld"><textarea id="stiPs" rows="10" style="height:auto;padding:6px 9px" data-in="sti.ps" placeholder="علی احمدی&#9;0012345679&#9;09121234567&#9;سرپرست کارگاه&#9;دفتر مرکزی&#9;1398/05/12">${esc(U().ps || '')}</textarea></div>
      <div class="acts mt8"><button class="btn pri" data-act="sti.psgo">${ic('check', 15)} پیش‌نمایش</button></div></div></div>`;
  }
  function vInc() {
    const u = U(), L = incList(), G = GAP.filter(gapVis);
    const sel = (f, cur, opts) => `<select style="width:auto;max-width:260px" data-ch="sti.fl" data-f="${f}">${opts.map(o => `<option value="${esc(o[0])}" ${String(cur || 'all') === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    const flt = `<div class="acts mb8" style="flex-wrap:wrap">${sel('pid', u.pid, [['all', 'همه‌ی محل‌های خدمت'], ['none', 'بدون محل خدمت']].concat(units().map(x => [x.id, uLbl(x)])))}${sel('gap', u.gap, [['all', 'همه‌ی کمبودها']].concat(G.map(g => [g[0], 'بدون ' + g[1]])))}<div style="width:230px"><input type="search" placeholder="جستجو: نام، کد پرسنلی، کد ملی…" value="${esc(u.q || '')}" data-in="sti.q" data-fid="stiq"></div><span class="sm mut">${dg(L.length)} نفر</span><span style="flex:1"></span>${L.length ? `<button class="btn" data-act="sti.incx">${ic('dl', 15)} دریافت فهرست برای تکمیل (اکسل)</button>` : ''}</div>`;
    const loc = r => { const c = curAsg(r); return c.length ? c.map(a => `<span class="stf-pp">${stfUnitOff(a.pid) ? ic('office', 12) : ic('hat', 12)}${esc(stfUnitName(a.pid))}</span>`).join('') : '<span class="chip warn"><i></i>بدون محل خدمت</span>'; };
    const rows = L.slice(0, 300).map(({ r, G: g }) => `<tr><td><b>${esc(r.n || '—')}</b><div class="xs mut3">${r.pc ? 'کد ' + esc(dg(r.pc)) + ' · ' : ''}${esc(r.title || '')}</div></td><td>${loc(r)}</td><td><div class="sti-g">${chips(g, 6)}</div></td><td><div class="row gap4" style="flex-wrap:wrap">${pdChips(pdStat(r))}</div></td><td class="nw"><button class="btn sm" data-act="sti.open" data-id="${esc(r.id)}">${ic('edit', 13)} ${stfAdm() ? 'تکمیل پرونده' : 'مشاهده'}</button></td></tr>`).join('');
    const none = stfL().some(r => (r.st || 'act') !== 'left') ? 'پرونده‌ی ناقصی با این فیلترها نیست' : 'هنوز کسی در بانک نفرات ثبت نشده است';
    return flt + xT([['نام و عنوان شغلی', 0, 'min-width:180px'], ['محل خدمت', 0, 'min-width:160px'], ['اطلاعات ثبت‌نشده', 0, 'min-width:260px'], ['مدارک پرونده', 0, 'min-width:170px'], ['', 0, 'width:130px']], rows, none)
      + (L.length > 300 ? '<p class="hint">فقط ۳۰۰ نفر اول نمایش داده شد؛ با فیلتر یا جستجو محدود کنید.</p>' : '')
      + `<p class="hint mt8">برای تکمیل گروهی: «دریافت فهرست برای تکمیل» را بزنید، خانه‌های خالی را در اکسل پر کنید و همان فایل را در «ورود از فایل اکسل» بدهید؛ نفرات با کد ملی یا کد پرسنلی شناخته می‌شوند و فقط خانه‌های خالی پرونده‌شان پر می‌شود.${hrFin() ? ' حقوق در «قراردادها» ثبت می‌شود.' : ''}</p>`;
  }
  VIEWS.sti = {
    render() {
      const u = U(), head = a => xHead('ورود نفرات موجود', 'کارکنانی را که هم‌اکنون در شرکت مشغول‌اند یک بار وارد کنید تا در نفرات پروژه‌ها، گزارش روزانه، حضور و غیاب و کارکرد بیایند. فقط «نام» الزامی است؛ حقوق و قرارداد را بعداً در «قراردادها» یا پرونده‌ی هر نفر تکمیل می‌کنید.', a);
      if (!stfSees()) return head('') + `<div class="banner warn">${ic('lock', 18)}<div>این بخش فقط برای دفتر مرکزی است.</div></div>`;
      if (!drOn()) return head('') + `<div class="banner warn">${ic('lock', 18)}<div>این بخش به اتصال حساب نیاز دارد.</div></div>`;
      if (!hrcHere()) return head('') + `<div class="banner">${ic('office', 18)}<div style="flex:1">بانک اطلاعات نفرات در دفتر مرکزی است.</div><button class="btn sm pri" data-act="sti.go">رفتن به دفتر مرکزی</button></div>`;
      stfLoad(); if (S.stf.st !== 'ready') return head('') + (S.stf.st === 'err' ? `<div class="banner bad">${ic('warn', 18)}<div>خواندن بانک نفرات انجام نشد. <a href="#" data-act="stf.ref">دوباره</a></div></div>` : '<div class="empty"><b>در حال بارگذاری…</b></div>');
      const adm = stfAdm(); if (!adm) u.tab = 'inc';
      const all = stfL(), act = all.filter(r => (r.st || 'act') !== 'left'), inc = act.filter(r => gaps(r).length), noA = act.filter(r => !hasAsg(r)).length, ini = all.filter(r => r.src === 'init').length, fin = hrFin(), nP = fin ? act.filter(noPay).length : 0;
      const kpi = (l, n, cls, s, g) => `<div class="kpi${g ? ' sti-k' : ''}"${g ? ` data-act="sti.tab" data-arg="inc" data-g="${g}" title="نمایش فهرست"` : ''}><label>${l}</label><div class="n ${cls || ''}">${dg(n)}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
      const kp = `<div class="kpis mb12">${kpi('کارکنان شاغل در بانک نفرات', act.length, '', ini ? `${dg(ini)} نفر از «ورود نفرات موجود»` : '')}${kpi('پرونده‌ی ناقص', inc.length, inc.length ? 'warn' : 'ok', 'اطلاعات لازمِ ثبت‌نشده', 'all')}${kpi('بدون محل خدمت', noA, noA ? 'warn' : 'ok', '', 'asg')}${fin ? kpi('حقوق تعیین‌نشده', nP, nP ? 'warn' : 'ok', 'در «قراردادها» ثبت می‌شود', 'pay') : ''}</div>`;
      const T = [['one', 'ثبت یک‌به‌یک'], ['xl', 'ورود از فایل اکسل'], ['ps', 'چسباندن از اکسل'], ['inc', `پرونده‌های ناقص (${dg(inc.length)})`]].filter(t => adm || t[0] === 'inc');
      const tabs = `<div class="hrx-sub mb12">${T.map(([k, l]) => `<button class="${u.tab === k ? 'on' : ''}" data-act="sti.tab" data-arg="${k}">${l}</button>`).join('')}</div>`;
      const pv = u.X && ((u.tab === 'xl' && u.X.via === 'xlsx') || (u.tab === 'ps' && u.X.via === 'paste'));
      const body = pv ? vPrev(u.X) : u.tab === 'one' ? vOne() : u.tab === 'xl' ? vXl() : u.tab === 'ps' ? vPs() : vInc();
      const acts = `${adm ? `<button class="btn" data-act="sti.tpl">${ic('dl', 15)} فایل نمونه‌ی اکسل</button>` : ''}<button class="btn" data-act="tl.goto" data-arg="stf">${ic('users', 15)} بانک اطلاعات نفرات</button>`;
      return head(acts) + kp + tabs + body;
    }
  };
  ACT['sti.tab'] = el => { if (S.modals && S.modals.length) closeModal(); const u = U(); u.tab = el.dataset.arg || 'one'; if (el.dataset.g) u.gap = el.dataset.g; if (S.view !== 'sti') go('sti'); else render(); };
  CHG['sti.fl'] = el => { U()[el.dataset.f] = el.value; render(); };
  INP['sti.q'] = el => { U().q = el.value; clearTimeout(INP.tsti); INP.tsti = setTimeout(render, 300); };
  ACT['sti.go'] = el => {
    const u = U(), d = (el && el.dataset) || {};
    if (d.pid && stfUnit(d.pid)) { u.pv = d.pid; if (u.f) { u.f.unit = d.pid; delete u.f.dc; } }
    if (d.arg) u.tab = d.arg;
    if (S.fmE) S.fmE = null; if (S.modals && S.modals.length) closeModal();
    const o = orgOff(); if (!hrcHere() && o) { if (!openProject(o.id)) return; }
    S.ui.tlm = 'hr'; go('sti');
  };
  /* باز کردن پرونده از همین صفحه و بازگشت به همین صفحه پس از ذخیره یا انصراف */
  ACT['sti.open'] = el => { if (S.modals && S.modals.length) closeModal(); U().ret = true; ACT['stf.open'](el); };
  ['stf.back', 'stf.save', 'stf.del'].forEach(k => { const a0 = ACT[k]; if (!a0) return; ACT[k] = async function () { const res = await a0.apply(this, arguments); try { const u = S.ui.sti; if (u && u.ret && !S.ui.stf.ed) { u.ret = false; if (S.view === 'stf') go('sti'); } } catch (e) { errLog(e, 'sti-r'); } return res; }; });
  { const g0 = go; go = function (v) { if (v !== 'stf' && v !== 'sti' && S.ui.sti) S.ui.sti.ret = false; return g0.apply(this, arguments); }; }
  /* پرونده‌ی نفر: قرارداد و حقوق از «قراردادها» */
  ACT['sti.ctr'] = el => {
    if (S.ui.stf.dirty) return toast('اول تغییرات پرونده را ذخیره کنید', 'warn');
    const id = el.dataset.id; S.ui.stf.ed = null; if (S.ui.sti) S.ui.sti.ret = false;
    if (typeof ACT['cf.new'] === 'function') ACT['cf.new']({ dataset: { id } });
  };

  /* ---------- منو، دسترسی ---------- */
  try {
    const M = TL_M.find(m => m.id === 'hr'), g = M && M.items.find(x => x.k === 'hr.ppl');
    const it = { l: 'ورود نفرات موجود', ls: 'ورود نفرات موجود', s: 'ورود نفرات', i: 'ul', v: 'sti', _m: 'hr', need: () => stfSees() && hrcHere() && drOn() };
    if (g && Array.isArray(g.vs)) { const k = g.vs.findIndex(x => x.v === 'hr' && (x.t || [])[0] === 'ppl'); g.vs.splice(k >= 0 ? k + 1 : g.vs.length, 0, it); }
    else if (M) { const k = M.items.findIndex(x => x.v === 'stf'); M.items.splice(k >= 0 ? k + 1 : 1, 0, it); }
  } catch (e) { errLog(e, 'sti-m'); }
  try { NAV.push(['sti', 'ورود نفرات موجود', 'ul', 'ورود نفرات']); } catch (e) { errLog(e, 'sti-n'); }
  try { VIEW_LBL.sti = 'ورود نفرات موجود'; } catch (e) { errLog(e, 'sti-n2'); }
  try { X_VBASE.sti = ['hr', 'stf']; } catch (e) { errLog(e, 'sti-n3'); }
  try { const x = ACC_JOBS.find(a => a[0] === 'hq'); if (x && x[3] && !x[3].includes('sti')) x[3].push('sti'); } catch (e) { errLog(e, 'sti-n4'); }
  { const rb = roBlock; roBlock = function (kind, key) { if (kind === 'act' && /^sti\.(tab|go|tpl|incx|open|xcancel)$/.test(key)) return false; if (kind !== 'act' && /^sti\.(q|fl)$/.test(key)) return false; return rb.apply(this, arguments); }; }

  /* ---------- بانک نفرات: دکمه، نشان پرونده‌ی ناقص و خلاصه ---------- */
  viewFilter('stf', function (h) {
    if (S.ui.stf.ed || !S.stf || S.stf.st !== 'ready' || !stfSees()) return h;
    try {
      if (stfAdm() && !isRO()) h = h.replace('<button class="btn" data-act="stf.xlsx">', `<button class="btn pri" data-act="sti.go">${ic('ul', 15)} ورود نفرات موجود</button><button class="btn" data-act="stf.xlsx">`)
        .replace('کارکنان ثابت شرکت را یک‌به‌یک یا گروهی (کپی از اکسل) اضافه کنید', 'کارکنانی را که هم‌اکنون در شرکت مشغول‌اند با «ورود نفرات موجود» (یک‌به‌یک، از فایل اکسل یا چسباندن) اضافه کنید؛ حقوق برای ثبت لازم نیست');
      h = h.replace(/<tr class="[^"]*">[\s\S]*?<\/tr>/g, seg => {
        const m = /data-act="stf\.open" data-id="([^"]+)"/.exec(seg); if (!m) return seg; const G = gaps(stfOf(m[1])); if (!G.length) return seg;
        return seg.replace('<div class="row gap4" style="flex-wrap:wrap">', '<div class="row gap4" style="flex-wrap:wrap">' + gapChip(G));
      });
      const n = stfL().filter(r => gaps(r).length).length, i = h.indexOf('<div class="acts mb8" style="flex-wrap:wrap">');
      if (n && i >= 0) h = h.slice(0, i) + `<div class="banner warn mb8">${ic('warn', 16)}<div style="flex:1" class="sm">پرونده‌ی <b>${dg(n)}</b> نفر ناقص است (اطلاعاتی مثل کد ملی، محل خدمت یا حقوق ثبت نشده). ثبت این‌ها برای کار با سامانه لازم نیست، ولی برای لیست بیمه و حقوق لازم می‌شود.</div><button class="btn sm" data-act="sti.go" data-arg="inc">فهرست پرونده‌های ناقص</button></div>` + h.slice(i);
    } catch (e) { errLog(e, 'sti-v'); }
    return h;
  });
  /* پرونده‌ی نفر: کادر «پرونده ناقص است» و منبع ثبت */
  {
    const e0 = stfEditor;
    stfEditor = function () {
      let h = e0.apply(this, arguments); const r = S.ui.stf.ed; if (!r) return h;
      try {
        const G = gaps(r), isNew = !S.stf.L.has(r.id), im = r.imp && r.imp.at ? r.imp : null;
        const src = im ? `<div class="xs mut mt4">ثبت در «ورود نفرات موجود»${im.via === 'xlsx' ? ' از فایل اکسل' + (im.f ? ` «${esc(im.f)}»` : '') : im.via === 'paste' ? ' (چسباندن از اکسل)' : ''} — ${fmtD(ts2dn(im.at))}${im.by ? ' — ' + esc(drName(im.by)) : ''}</div>` : '';
        if (!G.length && !src) return h;
        const pay = G.some(g => g.k === 'pay') && hrFin() && !isNew && stfAdm() && !isRO() && typeof ACT['cf.new'] === 'function';
        const box = G.length ? `<div class="banner warn mb12" style="align-items:flex-start">${ic('warn', 18)}<div style="flex:1"><b>پرونده ناقص است</b> <span class="sm">— ثبت‌نشده: ${esc(G.map(g => g.n).join('، '))}</span><div class="xs mut mt4">برای ذخیره لازم نیستند؛ هر وقت اطلاعات رسید همین‌جا وارد و ذخیره کنید${pay ? '. حقوق و قرارداد از «قراردادها» ثبت می‌شود' : ''}.</div>${src}</div>${pay ? `<button class="btn sm" data-act="sti.ctr" data-id="${esc(r.id)}">${ic('file', 14)} ثبت قرارداد و حقوق</button>` : ''}</div>`
          : `<div class="banner mb12">${ic('check', 18)}<div style="flex:1"><b>پرونده کامل است.</b>${src}</div></div>`;
        const i = h.indexOf('<div class="sheet mb12"><div class="sh"><h3>۱. مشخصات فردی</h3>'); if (i >= 0) h = h.slice(0, i) + box + h.slice(i);
      } catch (e) { errLog(e, 'sti-e'); }
      return h;
    };
  }
  /* نفرات پروژه و «قراردادها»: میان‌بر ورود نفرات موجود */
  {
    const t0 = tmPeople;
    tmPeople = function () {
      let h = t0.apply(this, arguments);
      try { if (stfAdm() && !isRO() && drOn() && S.P && h.includes('<button class="btn" data-act="tm.padd">')) h = h.replace('<button class="btn" data-act="tm.padd">', `<button class="btn" data-act="sti.go" data-pid="${esc(S.P.id)}" title="کارکنانی که هم‌اکنون در شرکت مشغول‌اند؛ بدون نیاز به حقوق">${ic('ul', 15)} ورود نفرات موجود</button><button class="btn" data-act="tm.padd">`); } catch (e) { errLog(e, 'sti-t'); }
      return h;
    };
  }
  viewFilter('hr', function (h) {
    try { if (S.ui.hr && S.ui.hr.tab === 'ctr' && stfAdm() && !isRO()) { const re = /(<button class="btn" data-act="cf\.new" data-x="ex">[\s\S]*?<\/button>)/; if (re.test(h)) h = h.replace(re, `$1<button class="btn" data-act="sti.go" title="کارکنانی که هم‌اکنون مشغول‌اند؛ بدون قرارداد و حقوق">${ic('ul', 15)} ورود نفرات موجود</button>`); } } catch (e) { errLog(e, 'sti-c'); }
    return h;
  });
  /* فرم درخواست استخدام: راهنمای کارکنانی که هم‌اکنون مشغول‌اند */
  {
    const fe0 = fmEditor;
    fmEditor = function () {
      let h = fe0.apply(this, arguments); const E = S.fmE;
      try {
        if (E && E.f && E.f.tp === 'hi' && E.isNew && stfAdm() && !isRO() && drOn()) {
          const b = `<div class="banner mb12">${ic('info', 18)}<div style="flex:1"><b>این فرم برای استخدام نیروی جدید است.</b> <span class="sm">کارکنانی را که هم‌اکنون در شرکت مشغول‌اند، بدون حقوق پیشنهادی و بدون مراحل استخدام، از «پرسنل و پرونده‌ها ← ورود نفرات موجود» وارد کنید.</span></div><button class="btn sm" data-act="sti.go">${ic('ul', 14)} ورود نفرات موجود</button></div>`;
          const i = h.indexOf('<div class="sheet'); if (i >= 0) h = h.slice(0, i) + b + h.slice(i);
        }
      } catch (e) { errLog(e, 'sti-h'); }
      return h;
    };
  }

  try {
    const css = document.createElement('style');
    css.textContent = '.sti-h{margin:14px 0 4px;font-size:13px;font-weight:600;color:var(--ink2);border-top:1px dashed var(--line2);padding-top:10px}.sti-pv tr.off td{opacity:.5}.sti-pv td{vertical-align:top}.sti-w{font-size:11.5px;line-height:1.7;color:var(--ink2)}.sti-g{display:flex;flex-wrap:wrap;gap:4px;align-items:center}.sti-g .chip{font-size:11px}.kpi.sti-k{cursor:pointer}.kpi.sti-k:hover{background:var(--hover)}.sti-steps{margin:0;padding-inline-start:20px;line-height:2.2;list-style-type:persian}.sti-steps li{margin-bottom:6px}';
    document.head.appendChild(css);
  } catch (e) { errLog(e, 'sti-css'); }

  window.__sti = { gaps, parseWb, parsePaste, resolve, buildRec, link, hk, pDate, pNid, pMob, mUnit, mDc, mRole, mCt, mEdu, hdrMap, PEND, TPL };
})();

