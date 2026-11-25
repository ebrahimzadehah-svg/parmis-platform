
/* ====================================================================
   خروجی Primavera P6 (XER) و MS Project XML — بازنویسی برای ورود بی‌خطا
   --------------------------------------------------------------------
   ایرادهای خروجی قبلی که پیدا شد:
   · نسخه‌ی سرآیند XER همیشه 19.12 بود. P6 فایلی را که نسخه‌اش از خودش
     بالاتر است وارد نمی‌کند (بیشتر نسخه‌های رایج 8.x تا 18 هستند).
   · متن فارسی با UTF-8 نوشته می‌شد، ولی P6 فایل XER را با کدصفحه‌ی ANSI
     ویندوز می‌خواند؛ هر حرف فارسی دو نویسه می‌شد و نام‌ها از سقف ۱۲۰
     نویسه‌ی P6 می‌گذشت.
   · برای فعالیت تمام‌شده‌ای که تاریخ شروع واقعی نداشت، شروع برنامه نوشته
     می‌شد که گاهی بعد از پایان واقعی بود. یک تاریخ واقعی هم بعد از تاریخ
     داده بود.
   · «Must Finish By» پروژه برابر پایان برنامه گذاشته می‌شد.
   · ۵۲ رابطه که پیش‌نیازش یک گروه (خلاصه) بود دور ریخته می‌شد.
   · WBS بدون OBS بود و کد کوتاه هر گره کل مسیر را داشت.
   · در XML، گره‌ی پروژه شناسه‌ی ۱ داشت (باید ۰ باشد)، ترتیب چند عنصر با
     شِمای MS Project نمی‌خواند، قیدها همه «شروع نه زودتر از» می‌شد و
     تأخیر «پایان + ماه» روز حساب می‌شد.
   حالا هر دو خروجی از یک مدل ساخته می‌شوند: تاریخ‌های واقعی همان برآوردی
   است که برنامه برای پیشرفت به کار می‌برد، تاریخ‌های باقی‌مانده از
   پیش‌بینی موتور زمان‌بندی، روابط گروه به فعالیت‌های همان گروه، و پیش از
   دانلود، ساختار فایل وارسی می‌شود.
   ==================================================================== */
(function () {
  'use strict';
  if (typeof xXer !== 'function' || typeof ACT !== 'object') return;

  /* ---------- کدگذاری Windows-1256 (با جایگزینی نزدیک برای حروفی که در آن نیست) ---------- */
  const CP = '€پ‚ƒ„…†‡ˆ‰ٹ‹Œچژڈگ‘’“”•–—ک™ڑ›œ‌‍ں ،¢£¤¥¦§¨©ھ«¬­®¯°±²³´µ¶·¸¹؛»¼½¾؟ہءآأؤإئابةتثجحخدذرزسشصض×طظعغـفقكàلâمنهوçèéêëىيîïًٌٍَôُِ÷ّùْûü‎‏ے';
  const CPM = new Map(); for (let k = 0; k < 128; k++) CPM.set(CP.charCodeAt(k), 0x80 + k);
  /* ی و ې ← ي؛ ە و ۀ ← ه؛ ٱ ← ا؛ همزه‌ی بالا و الف کوچک حذف؛ ٫ ٬ ٪ ← . , % */
  const FIT = { 0x06CC: 0xED, 0x06D0: 0xED, 0x0654: -1, 0x0670: -1, 0x066B: 0x2E, 0x066C: 0x2C, 0x066A: 0x25, 0x06D5: 0xE5, 0x06C0: 0xE5, 0x0671: 0xC7, 0x2212: 0x2D, 0x200B: -1, 0xFEFF: -1, 0x00D8: 0x4F, 0x00F8: 0x6F, 0x2010: 0x2D, 0x2011: 0x2D, 0x2032: 0x27, 0x2033: 0x22 };
  function cp1256(str) {
    const out = new Uint8Array(str.length); let n = 0, unk = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i); let b;
      if (c < 0x80) b = c;
      else if (c >= 0x06F0 && c <= 0x06F9) b = 0x30 + c - 0x06F0;
      else if (c >= 0x0660 && c <= 0x0669) b = 0x30 + c - 0x0660;
      else if (FIT[c] !== undefined) b = FIT[c];
      else if (CPM.has(c)) b = CPM.get(c);
      else { b = 0x3F; unk++; }
      if (b >= 0) out[n++] = b;
    }
    const r = out.slice(0, n); r.unk = unk; return r;
  }

  /* ---------- GUID تصادفی ۲۲ نویسه‌ای مثل P6 (هر خروجی تازه، تا در پایگاه P6 تکراری نشود) ---------- */
  function guid() {
    const b = new Uint8Array(16);
    try { crypto.getRandomValues(b); } catch (e) { for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
    let s = ''; for (let i = 0; i < 16; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/=+$/, '');
  }

  const VERS = ['6.2', '7.0', '8.2', '8.3', '8.4', '15.1', '15.2', '16.1', '16.2', '17.12', '18.8', '19.12', '20.12', '21.12', '22.12', '23.12'];
  const DEF_VER = '8.2';
  const pref = (k, d) => { try { return localStorage.getItem('pax.p6.' + k) || d; } catch (e) { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem('pax.p6.' + k, v); } catch (e) { /* فقط یادآوری انتخاب */ } };
  const MODE_OFF = m => m === 'fri' ? [6] : m === 'thufri' ? [5, 6] : [];
  const WEEK_D = m => 7 - MODE_OFF(m).length;

  /* ---------- تقویم‌ها: تقویم پروژه + تقویم‌های تعریف‌شده (تعطیلات پروژه در همه) ---------- */
  function calList(P) {
    const pHol = (P.info && P.info.holidays) || [], seen = new Set();
    const uniq = n => { let x = String(n || 'تقویم').slice(0, 56); const b = x; let k = 1; while (seen.has(x)) x = b + ' ' + (++k); seen.add(x); return x; };
    const L = [{ id: '', k: 1, n: uniq('تقویم پروژه - ' + ((typeof X_CMODE === 'object' && X_CMODE[(P.info && P.info.cal) || 'all']) || '')), mode: (P.info && P.info.cal) || 'all', hol: pHol.slice() }];
    (P.cals || []).forEach((c, i) => L.push({ id: c.id, k: i + 2, n: uniq(c.n), mode: c.mode || 'all', hol: pHol.concat(c.hol || []) }));
    return L;
  }

  /* ---------- روابط: همان شبکه‌ای که موتور زمان‌بندی حساب می‌کند ----------
     پیش‌نیازی که خودش گروه است: در این برنامه پایان گروه = دیرترین پایان زیرمجموعه‌ها.
     در P6 گروه‌های WBS رابطه ندارند؛ پس FS/FF از گروه به «فعالیت‌های پایانی» گروه
     (برگ‌هایی که جانشین FS/FF با تأخیر نامنفی درون همان گروه ندارند) وصل می‌شود و
     SS/SF از گروه به فعالیتی که زودتر از همه شروع می‌شود. پیش‌نیازی که روی خود ردیف
     گروه نوشته شده، در زمان‌بندی همین برنامه هم اثری ندارد و منتقل نمی‌شود. */
  function links(R, fc) {
    const T = R.T, C = R.C, N = R.N, out = new Map(); let fromSum = 0, onSum = 0, bad = 0;
    const S0 = x => fc && C[x].xs != null ? C[x].xs : C[x].es, F0 = x => fc && C[x].xf != null ? C[x].xf : C[x].ef;
    const leaves = j => C[j].lv.filter(x => x > 0 && !C[x].sum);
    const tm = new Map(), sm = new Map();
    const term = j => {
      if (!tm.has(j)) { const L = leaves(j), set = new Set(L), nt = new Set(); L.forEach(x => (N.rel[x] || []).forEach(p => { if (set.has(p.j) && (p.t === 'FS' || p.t === 'FF' || p.t === 'FSM') && p.lag >= 0) nt.add(p.j); })); const r = L.filter(x => !nt.has(x)); tm.set(j, r.length ? r : L); }
      return tm.get(j);
    };
    const first = j => {
      if (!sm.has(j)) { const L = leaves(j); let m = Infinity; L.forEach(x => { if (S0(x) < m) m = S0(x); }); const r = L.filter(x => S0(x) === m); sm.set(j, r.length ? r : L); }
      return sm.get(j);
    };
    /* «پایان + ماه»: تأخیر به روز کاری تقویم پیش‌نیاز، طوری که شروع جانشین همان روز ماه بعد شود
       (P6 تأخیر ماهانه ندارد؛ از پایانِ همان برنامه‌ای که در فایل می‌آید حساب می‌شود) */
    const fsmLag = (a, m) => { const lc = (N.cals && N.cals[a]) || R.cal, ef = F0(a); return calDiff(lc, ef, addMonths(ef, m) - 1); };
    /* گروهی که پیش‌نیاز پایانیِ چند فعالیت است: به‌جای تکثیر روابط از همه‌ی فعالیت‌های پایانی‌اش به هر جانشین،
       یک نقطه‌ی عطف «پایان گروه» درون همان گروه می‌آید (روال معمول P6)؛ تأخیر روابط آن مثل همین برنامه با تقویم پروژه است */
    const fan = new Map();
    for (let i = 1; i < C.length; i++) { if (C[i].sum) continue; (N.rel[i] || []).forEach(p => { const j = p.j; if (j > 0 && C[j].sum && C[j].lv.indexOf(i) < 0 && (p.t === 'FS' || p.t === 'FF' || p.t === 'FSM')) fan.set(j, (fan.get(j) || 0) + 1); }); }
    const virt = [], vOf = new Map();
    fan.forEach((sn, j) => { const tn = term(j).length; if (tn * sn > tn + sn + 1) { const v = { vi: C.length + virt.length, j, term: term(j) }; v.d = Math.max(...v.term.map(F0)); virt.push(v); vOf.set(j, v); } });
    for (let i = 1; i < C.length; i++) {
      if (C[i].sum) { onSum += (T[i].pr || []).length; continue; }
      (N.rel[i] || []).forEach(p => {
        const j = p.j;
        if (j <= 0 || (C[j].sum && C[j].lv.indexOf(i) >= 0)) { bad++; return; }
        const ty = p.t === 'FSM' ? 'FS' : p.t;
        let src = [j];
        let v = null;
        if (C[j].sum) { fromSum++; if ((ty === 'FS' || ty === 'FF') && vOf.has(j)) { v = vOf.get(j); src = [v.vi]; } else src = ty === 'FS' || ty === 'FF' ? term(j) : first(j); }
        src.forEach(a => {
          if (a === i) return;
          const lag = p.t === 'FSM' ? (v ? calDiff(R.cal, v.d, addMonths(v.d, p.lag) - 1) : fsmLag(a, p.lag)) : p.lag, k = a + '>' + i + ':' + ty, o = out.get(k);
          if (!o) out.set(k, { a, b: i, t: ty, lag }); else if (lag > o.lag) o.lag = lag;
        });
      });
    }
    virt.forEach(v => v.term.forEach(a => { const k = a + '>' + v.vi + ':FS'; if (!out.has(k)) out.set(k, { a, b: v.vi, t: 'FS', lag: 0 }); }));
    return { list: [...out.values()], fromSum, onSum, bad, virt };
  }

  /* ---------- مدل مشترک: تاریخ داده، تاریخ‌های واقعی، باقی‌مانده و شناوری هر فعالیت ---------- */
  function model(opt) {
    opt = opt || {};
    const P = S.P, R = S.R, T = P.tasks, C = R.C, N = R.N, FX = R.FX || null;
    /* noProg: برنامه‌ی پایه بدون پیشرفت (تاریخ داده = آغاز پروژه)، حتی اگر پیشرفت ثبت شده باشد */
    const np = !!opt.noProg;
    let last = -Infinity, prog = 0;
    for (let i = 1; i < T.length && !np; i++) {
      if (C[i].sum) continue;
      if (T[i].af || T[i].as || (+C[i].eff || 0) > 0) prog++;
      for (const x of [T[i].as, T[i].af]) { const d = x ? iso2dn(x) : null; if (d != null && d > last) last = d; }
    }
    /* تاریخ داده‌ی P6 آغاز نخستین روزِ کارِ باقی‌مانده است:
       · برنامه‌ای که هنوز پیشرفتی ندارد (مثل ارسال برنامه‌ی پایه): آغاز پروژه، تا برنامه جابه‌جا نشود؛
       · به‌روزرسانی: روز بعد از تاریخ وضعیت (و اگر تاریخ واقعی‌ای بعد از آن ثبت شده، بعد از آن). */
    const st = iso2dn(P.info.start) != null ? iso2dn(P.info.start) : C[0].es;
    const mode = prog || opt.dd === 'status' ? 'status' : 'start', fc = mode === 'status';
    const DD = fc ? Math.max(S.asOf + 1, last + 1) : Math.min(st, C[0].es);
    const A = new Array(T.length).fill(null), est = { as: 0, af: 0 };
    for (let i = 1; i < T.length; i++) {
      if (C[i].sum) continue;
      const t = T[i], c = C[i], cal = (N.cals && N.cals[i]) || R.cal, ms = !!t.ms, fin = ms && ((N.mk && N.mk[i]) || msKind(t)) === 'f';
      const pct = np ? 0 : clamp(+c.eff || 0, 0, 1), done = !np && (!!t.af || pct >= 1 - 1e-9), active = !np && !done && !ms && (!!t.as || pct > 0);
      const dur = ms ? 0 : Math.max(1, c.dur | 0), xs = fc && c.xs != null ? c.xs : c.es, xf = fc && c.xf != null ? c.xf : c.ef;
      let as = null, af = null, es, ef, rs = null, rem;
      if (done) {
        /* همان برآورد موتور: پایان = پایان واقعی یا کمینه‌ی (تاریخ وضعیت، پایان برنامه)؛ شروع ≤ پایان */
        af = Math.min(xf, DD - 1); as = ms ? af : Math.min(xs, af);
        if (!t.af) est.af++; if (!ms && !t.as) est.as++;
        es = as; ef = af; rem = 0;
      } else if (active) {
        as = Math.min(xs, DD - 1); if (!t.as) est.as++;
        rs = cal.next(Math.max(FX && FX.RS && FX.RS[i] != null ? FX.RS[i] : DD, DD));
        ef = Math.max(xf, rs); es = as; rem = Math.max(1, calDiff(cal, rs - 1, ef));
      } else {
        es = fin ? Math.max(xs, DD - 1) : Math.max(xs, DD); ef = ms ? es : Math.max(xf, es); rem = dur;
      }
      const tf = done ? 0 : fc && c.xtf != null ? c.xtf : (isFinite(c.tf) ? c.tf : 0);
      const lsR = done ? as : cal.shift(rs != null ? rs : es, tf), lf = done ? af : cal.shift(ef, tf);
      A[i] = { i, t, c, cal, ms, fin, done, active, pct, dur, as, af, es, ef, rs, rem, tf, lsR, lf, crit: !done && !!(fc && c.xcrit != null ? c.xcrit : c.crit) };
    }
    const L = links(R, fc);
    L.virt.forEach(v => {
      const j = v.j, tl = v.term, all = tl.every(a => A[a] && A[a].done), d = Math.max(...tl.map(a => A[a] ? A[a].ef : (fc && C[a].xf != null ? C[a].xf : C[a].ef)));
      const ef = all ? d : Math.max(d, DD - 1), plan = Math.max(...tl.map(a => C[a].ef)), tfs = tl.filter(a => A[a] && !A[a].done && A[a].ef === d).map(a => A[a].tf), tf = all ? 0 : (tfs.length ? Math.min(...tfs) : 0);
      A[v.vi] = { i: v.vi, v: 1, par: j, t: { id: T[j].id + '-F', name: ('پایان ' + (T[j].name || '')).slice(0, 120), ms: true }, c: { es: plan, ef: plan }, cal: R.cal, ms: true, fin: true, done: all, active: false, pct: all ? 1 : 0, dur: 0, as: all ? ef : null, af: all ? ef : null, es: ef, ef, rs: null, rem: 0, tf, lsR: all ? ef : R.cal.shift(ef, tf), lf: all ? ef : R.cal.shift(ef, tf), crit: !all && tf <= 0 };
    });
    const n = A.filter(Boolean).length, w = 1 + C.filter((c, i) => i > 0 && c.sum).length;
    const fin = fc && R.fcEnd != null && isFinite(R.fcEnd) ? R.fcEnd : C[0].ef;
    return { DD, A, est, links: L, n, w, mode, prog, st, fin, np };
  }

  /* ---------- ساخت XER ---------- */
  function xerBuild(opt) {
    opt = opt || {};
    const M = opt.M || model(), P = S.P, R = S.R, T = P.tasks, C = R.C;
    const s = (v, max) => { const x = String(v == null ? '' : v).replace(/[\t\r\n\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim(); return max && x.length > max ? x.slice(0, max).trim() : x; };
    const dt = (d, h) => d == null || !isFinite(d) ? '' : dn2iso(d) + ' ' + (h || '08:00');
    const now = dn2iso(todayDn()), stamp = now + ' 00:00';
    const out = [['ERMHDR', opt.ver || DEF_VER, now, 'Project', 'admin', 'admin', 'dbxDatabaseNoName', 'Project Management', 'USD'].join('\t')];
    const tbl = (name, f, rows) => { out.push('%T\t' + name, '%F\t' + f.join('\t')); rows.forEach(r => out.push('%R\t' + f.map(k => r[k] == null ? '' : String(r[k])).join('\t'))); };

    /* تقویم: روزهای P6 ۱=یکشنبه … ۷=شنبه؛ روزهای این برنامه ۰=شنبه … ۶=جمعه؛ ساعت کار ۸ تا ۱۶ */
    const NL = '\u007f\u007f', pDay = [7, 1, 2, 3, 4, 5, 6];
    const calData = (mode, hol) => {
      const off = MODE_OFF(mode), L = ['(0||CalendarData()(', '  (0||DaysOfWeek()('];
      for (let d = 1; d <= 7; d++) { if (off.indexOf(pDay.indexOf(d)) < 0) L.push('    (0||' + d + '()(', '      (0||0(s|08:00|f|16:00)())))'); else L.push('    (0||' + d + '()())'); }
      L[L.length - 1] += '))';
      L.push('  (0||VIEW(ShowTotal|Y)())');
      const ex = [...new Set((hol || []).map(iso2dn).filter(x => x != null))].sort((a, b) => a - b);
      if (ex.length) { L.push('  (0||Exceptions()('); ex.forEach((d, k) => L.push('    (0||' + k + '(d|' + (d + 25569) + ')())')); L[L.length - 1] += '))'; }
      else L.push('  (0||Exceptions()())');
      L[L.length - 1] += '))';
      return L.join(NL) + NL;
    };
    const cals = calList(P), cid = id => (cals.find(c => c.id === (id || '')) || cals[0]).k;

    const code = s(P.info.code || 'PRJ', 20) || 'PRJ', st = M.st, fcEnd = M.fin, mfb = P.info.mfb ? iso2dn(P.info.mfb) : null;
    tbl('OBS', ['obs_id', 'parent_obs_id', 'guid', 'seq_num', 'obs_name', 'obs_descr'], [{ obs_id: 1, parent_obs_id: '', guid: guid(), seq_num: 0, obs_name: 'Enterprise', obs_descr: '' }]);
    /* export_flag = Y: پنجره‌ی Import Project Options در P6 فقط پروژه‌هایی را نشان می‌دهد که این پرچم را دارند
       (پروژه‌ای که فقط به خاطر رابطه‌ی بیرونی در فایل آمده N است). بدون آن، فهرست پروژه‌ها خالی می‌ماند. */
    tbl('PROJECT', ['proj_id', 'fy_start_month_num', 'allow_complete_flag', 'project_flag', 'name_sep_char', 'def_complete_pct_type', 'proj_short_name', 'clndr_id', 'task_code_base', 'task_code_step', 'priority_num', 'last_recalc_date', 'plan_start_date', 'plan_end_date', 'scd_end_date', 'add_date', 'def_duration_type', 'guid', 'add_by_name', 'def_task_type', 'export_flag'],
      [{ proj_id: 1, fy_start_month_num: 1, allow_complete_flag: 'Y', project_flag: 'Y', name_sep_char: '.', def_complete_pct_type: 'CP_Phys', proj_short_name: code, clndr_id: 1, task_code_base: 1000, task_code_step: 10, priority_num: 10, last_recalc_date: dt(M.DD, '00:00'), plan_start_date: dt(st), plan_end_date: mfb != null ? dt(mfb, '16:00') : '', scd_end_date: dt(fcEnd, '16:00'), add_date: stamp, def_duration_type: 'DT_FixedDUR2', guid: guid(), add_by_name: 'admin', def_task_type: 'TT_Task', export_flag: 'Y' }]);
    tbl('CALENDAR', ['clndr_id', 'default_flag', 'clndr_name', 'proj_id', 'base_clndr_id', 'last_chng_date', 'clndr_type', 'day_hr_cnt', 'week_hr_cnt', 'month_hr_cnt', 'year_hr_cnt', 'rsrc_private', 'clndr_data'],
      cals.map(c => { const w = WEEK_D(c.mode) * 8; return { clndr_id: c.k, default_flag: 'N', clndr_name: s(c.n, 60), proj_id: 1, base_clndr_id: '', last_chng_date: stamp, clndr_type: 'CA_Project', day_hr_cnt: 8, week_hr_cnt: w, month_hr_cnt: Math.round(w * 52 / 12), year_hr_cnt: w * 52, rsrc_private: 'N', clndr_data: calData(c.mode, c.hol) }; }));

    /* WBS: کد کوتاه هر گره بخش آخر کد WBS است؛ P6 کد کامل را از والدها می‌سازد */
    const par = parentIndex(T), wid = i => i <= 0 ? 100 : 100 + i;
    const wbsRows = [{ wbs_id: 100, proj_id: 1, obs_id: 1, seq_num: 0, est_wt: 1, proj_node_flag: 'Y', sum_data_flag: 'Y', status_code: 'WS_Open', wbs_short_name: code, wbs_name: s(P.info.name, 100) || code, parent_wbs_id: '', guid: guid() }];
    const used = new Map();
    for (let i = 1; i < T.length; i++) {
      if (!C[i].sum) continue;
      const segs = String(C[i].wbs || '').split('.'), pk = wid(par[i]); let sh = s(segs[segs.length - 1] || String(i), 20) || String(i);
      if (!used.has(pk)) used.set(pk, new Set()); const U = used.get(pk), base = sh; let q = 1; while (U.has(sh)) sh = (base + '_' + (++q)).slice(-20); U.add(sh);
      wbsRows.push({ wbs_id: wid(i), proj_id: 1, obs_id: 1, seq_num: i, est_wt: 1, proj_node_flag: 'N', sum_data_flag: 'N', status_code: 'WS_Open', wbs_short_name: sh, wbs_name: s(T[i].name, 100) || sh, parent_wbs_id: wid(par[i]), guid: guid() });
    }

    const rows = [];
    M.A.forEach(a => {
      if (!a) return;
      const { i, t, done, active, ms, fin } = a, sH = fin ? '16:00' : '08:00', fH = ms && !fin ? '08:00' : '16:00';
      const pct = done ? 100 : active ? Math.min(99, Math.round(a.pct * 100)) : 0;
      const ct = t.ct === 'ALAP' ? 'CS_ALAP' : t.cs ? (CON_XER[t.ct] || 'CS_MSOA') : '';
      const cH = /^(FNET|FNLT|FO|MF)$/.test(t.ct || '') ? '16:00' : '08:00';
      rows.push({
        task_id: 1000 + i, proj_id: 1, wbs_id: wid(a.v ? a.par : par[i]), clndr_id: cid(t.cal), phys_complete_pct: pct, rev_fdbk_flag: 'N', est_wt: 1, lock_plan_flag: 'N', auto_compute_act_flag: 'N', complete_pct_type: 'CP_Phys',
        task_type: ms ? (fin ? 'TT_FinMile' : 'TT_Mile') : 'TT_Task', duration_type: 'DT_FixedDUR2', status_code: done ? 'TK_Complete' : active ? 'TK_Active' : 'TK_NotStart',
        task_code: s(t.id, 40), task_name: s(t.name, 120) || s(t.id, 40), total_float_hr_cnt: done ? '' : Math.round(a.tf * 8),
        remain_drtn_hr_cnt: a.rem * 8, act_work_qty: 0, remain_work_qty: 0, target_work_qty: 0, target_drtn_hr_cnt: a.dur * 8, target_equip_qty: 0, act_equip_qty: 0, remain_equip_qty: 0,
        cstr_date: t.cs && t.ct !== 'ALAP' ? dt(iso2dn(t.cs), cH) : '', act_start_date: done || active ? dt(a.as, sH) : '', act_end_date: done ? dt(a.af, fH) : '',
        late_start_date: dt(a.lsR, sH), late_end_date: dt(a.lf, fH), expect_end_date: '',
        early_start_date: dt(a.es, sH), early_end_date: dt(a.ef, fH), restart_date: done ? '' : dt(active ? a.rs : a.es, sH), reend_date: done ? '' : dt(a.ef, fH),
        target_start_date: dt(a.c.es, sH), target_end_date: dt(a.c.ef, fH), rem_late_start_date: done ? '' : dt(a.lsR, sH), rem_late_end_date: done ? '' : dt(a.lf, fH),
        cstr_type: ct, priority_type: 'PT_Normal', guid: guid(), driving_path_flag: a.crit ? 'Y' : 'N',
        create_date: stamp, update_date: stamp, create_user: 'admin', update_user: 'admin'
      });
    });
    const preds = M.links.list.map((l, k) => ({ task_pred_id: k + 1, task_id: 1000 + l.b, pred_task_id: 1000 + l.a, proj_id: 1, pred_proj_id: 1, pred_type: 'PR_' + l.t, lag_hr_cnt: Math.round(l.lag * 8) }));
    tbl('PROJWBS', ['wbs_id', 'proj_id', 'obs_id', 'seq_num', 'est_wt', 'proj_node_flag', 'sum_data_flag', 'status_code', 'wbs_short_name', 'wbs_name', 'parent_wbs_id', 'guid'], wbsRows);
    tbl('TASK', ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'phys_complete_pct', 'rev_fdbk_flag', 'est_wt', 'lock_plan_flag', 'auto_compute_act_flag', 'complete_pct_type', 'task_type', 'duration_type', 'status_code', 'task_code', 'task_name', 'total_float_hr_cnt', 'remain_drtn_hr_cnt', 'act_work_qty', 'remain_work_qty', 'target_work_qty', 'target_drtn_hr_cnt', 'target_equip_qty', 'act_equip_qty', 'remain_equip_qty', 'cstr_date', 'act_start_date', 'act_end_date', 'late_start_date', 'late_end_date', 'expect_end_date', 'early_start_date', 'early_end_date', 'restart_date', 'reend_date', 'target_start_date', 'target_end_date', 'rem_late_start_date', 'rem_late_end_date', 'cstr_type', 'priority_type', 'guid', 'driving_path_flag', 'create_date', 'update_date', 'create_user', 'update_user'], rows);
    tbl('TASKPRED', ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt'], preds);
    out.push('%E');
    return { txt: out.join('\r\n') + '\r\n', n: rows.length, r: preds.length, w: wbsRows.length, M };
  }

  /* ---------- وارسی ساختار XER پیش از دانلود ---------- */
  function xerCheck(txt) {
    const bad = [], tb = {}; let cur = null, f = null, ln = 0;
    const lines = txt.split('\r\n');
    if (!/^ERMHDR\t\d+\.\d+\t\d{4}-\d{2}-\d{2}\t/.test(lines[0] || '')) bad.push('سرآیند ERMHDR درست نیست');
    if (lines[lines.length - 1] !== '' || lines[lines.length - 2] !== '%E') bad.push('فایل با %E تمام نمی‌شود');
    lines.forEach(l => {
      ln++; if (!l || ln === 1 || l === '%E') return; const a = l.split('\t');
      if (a[0] === '%T') { cur = a[1]; if (tb[cur]) bad.push('جدول تکراری ' + cur); tb[cur] = []; f = null; }
      else if (a[0] === '%F') f = a.slice(1);
      else if (a[0] === '%R') { if (!f) bad.push('سطر ' + ln + ' بدون فیلد'); else if (a.length - 1 !== f.length) bad.push('سطر ' + ln + ' (' + cur + '): ' + (a.length - 1) + ' مقدار برای ' + f.length + ' فیلد'); else { const o = {}; f.forEach((k, i) => { o[k] = a[i + 1]; }); tb[cur].push(o); } }
      else bad.push('سطر ' + ln + ' نامعتبر');
    });
    ['PROJECT', 'CALENDAR', 'PROJWBS', 'TASK', 'TASKPRED'].forEach(k => { if (!tb[k]) bad.push('جدول ' + k + ' نیست'); });
    const pr = (tb.PROJECT || [])[0] || {}, dd = pr.last_recalc_date || '';
    if ((tb.PROJECT || []).length !== 1) bad.push('فایل باید دقیقاً یک پروژه داشته باشد');
    if (pr.export_flag !== 'Y') bad.push('پروژه export_flag=Y ندارد؛ P6 آن را در فهرست ورود نشان نمی‌دهد');
    if (!pr.proj_short_name || pr.proj_short_name.length > 20) bad.push('شناسه‌ی پروژه (Project ID) خالی یا بلندتر از ۲۰ نویسه است');
    const W = new Map((tb.PROJWBS || []).map(w => [w.wbs_id, w])), K = new Set((tb.CALENDAR || []).map(c => c.clndr_id)), A = new Set((tb.TASK || []).map(t => t.task_id));
    if (!K.has(pr.clndr_id)) bad.push('تقویم پروژه نیست');
    (tb.CALENDAR || []).forEach(c => { const o = (c.clndr_data.match(/\(/g) || []).length, z = (c.clndr_data.match(/\)/g) || []).length; if (o !== z) bad.push('پرانتزهای تقویم ' + c.clndr_id + ' نابرابر'); });
    const D = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/, sib = new Set();
    (tb.PROJWBS || []).forEach(w => {
      if (w.parent_wbs_id && !W.has(w.parent_wbs_id)) bad.push('WBS ' + w.wbs_id + ' والد ندارد');
      if (!w.wbs_short_name || w.wbs_short_name.length > 20) bad.push('کد WBS نامعتبر: ' + w.wbs_id);
      if ((w.wbs_name || '').length > 100) bad.push('نام WBS بلند: ' + w.wbs_id);
      const k = w.parent_wbs_id + '/' + w.wbs_short_name; if (sib.has(k)) bad.push('کد WBS تکراری زیر یک والد: ' + w.wbs_short_name); sib.add(k);
    });
    const codes = new Set(), dates = ['act_start_date', 'act_end_date', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'target_start_date', 'target_end_date', 'restart_date', 'reend_date', 'cstr_date', 'rem_late_start_date', 'rem_late_end_date'];
    (tb.TASK || []).forEach(t => {
      const id = t.task_code;
      if (!W.has(t.wbs_id)) bad.push('فعالیت ' + id + ' WBS ندارد');
      if (!K.has(t.clndr_id)) bad.push('فعالیت ' + id + ' تقویم ندارد');
      if (!id || codes.has(id)) bad.push('شناسه‌ی خالی یا تکراری: ' + id); codes.add(id);
      if (!t.task_name || t.task_name.length > 120) bad.push('نام فعالیت نامعتبر: ' + id);
      dates.forEach(k => { if (t[k] && !D.test(t[k])) bad.push('تاریخ نادرست ' + id + ' ' + k); });
      if (t.act_start_date && t.act_end_date && t.act_start_date > t.act_end_date) bad.push('شروع واقعی بعد از پایان واقعی: ' + id);
      if (dd && ((t.act_end_date && t.act_end_date > dd) || (t.act_start_date && t.act_start_date > dd))) bad.push('تاریخ واقعی بعد از تاریخ داده: ' + id);
      if (t.status_code === 'TK_Complete' && (!t.act_start_date || !t.act_end_date || +t.remain_drtn_hr_cnt)) bad.push('تمام‌شده‌ی ناقص: ' + id);
      if (t.status_code === 'TK_Active' && (!t.act_start_date || t.act_end_date)) bad.push('در جریانِ ناقص: ' + id);
      if (t.status_code === 'TK_NotStart' && (t.act_start_date || t.act_end_date)) bad.push('شروع‌نشده با تاریخ واقعی: ' + id);
      if (/Mile/.test(t.task_type) && +t.target_drtn_hr_cnt) bad.push('مایلستون با مدت: ' + id);
      if (!/^TT_(Task|Mile|FinMile)$/.test(t.task_type) || !/^TK_(NotStart|Active|Complete)$/.test(t.status_code)) bad.push('نوع یا وضعیت نامعتبر: ' + id);
      if (!(+t.phys_complete_pct >= 0 && +t.phys_complete_pct <= 100)) bad.push('درصد نامعتبر: ' + id);
    });
    const pp = new Set();
    (tb.TASKPRED || []).forEach(p => {
      if (!A.has(p.task_id) || !A.has(p.pred_task_id)) bad.push('رابطه‌ی ' + p.task_pred_id + ' به فعالیت ناموجود');
      if (p.task_id === p.pred_task_id) bad.push('رابطه‌ی فعالیت با خودش: ' + p.task_pred_id);
      if (!/^PR_(FS|SS|FF|SF)$/.test(p.pred_type) || !/^-?\d+$/.test(p.lag_hr_cnt)) bad.push('نوع یا تأخیر رابطه نامعتبر: ' + p.task_pred_id);
      const k = p.pred_task_id + '>' + p.task_id + ':' + p.pred_type; if (pp.has(k)) bad.push('رابطه‌ی تکراری: ' + p.task_pred_id); pp.add(k);
    });
    return { bad, counts: { wbs: (tb.PROJWBS || []).length, task: (tb.TASK || []).length, pred: (tb.TASKPRED || []).length }, tb };
  }

  /* ---------- MS Project XML (در P6 با Import ← Microsoft Project هم باز می‌شود) ----------
     ترتیب عنصرها طبق شِمای MSPDI؛ گره‌ی پروژه UID=0؛ شناسه‌ی فعالیت در Text1. */
  function xmlBuild(opt) {
    opt = opt || {};
    const M = opt.M || model(), P = S.P, R = S.R, T = P.tasks, C = R.C;
    const xe = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const xdt = (dn, h) => dn2iso(dn) + 'T' + (h || '08:00') + ':00', dur = n => 'PT' + Math.max(0, Math.round(n * 8)) + 'H0M0S';
    const cals = calList(P), cid = id => (cals.find(c => c.id === (id || '')) || cals[0]).k;
    const msOff = (mode, k) => MODE_OFF(mode).indexOf(k === 7 ? 0 : k) >= 0; /* MSP: ۱=یکشنبه … ۷=شنبه */
    const calX = c => '<Calendar><UID>' + c.k + '</UID><Name>' + xe(c.n) + '</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>'
      + [1, 2, 3, 4, 5, 6, 7].map(k => '<WeekDay><DayType>' + k + '</DayType><DayWorking>' + (msOff(c.mode, k) ? 0 : 1) + '</DayWorking>' + (msOff(c.mode, k) ? '' : '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>') + '</WeekDay>').join('')
      + '</WeekDays>' + (c.hol.length ? '<Exceptions>' + [...new Set(c.hol)].sort().map(h => '<Exception><EnteredByOccurrences>0</EnteredByOccurrences><TimePeriod><FromDate>' + h + 'T00:00:00</FromDate><ToDate>' + h + 'T23:59:00</ToDate></TimePeriod><Occurrences>1</Occurrences><Name>تعطیل</Name><Type>1</Type><DayWorking>0</DayWorking></Exception>').join('') + '</Exceptions>' : '') + '</Calendar>';
    const MSC = { SNET: 4, SNLT: 5, SO: 2, FNET: 6, FNLT: 7, FO: 3, MS: 2, MF: 3, ALAP: 1 }, LT = { FF: 0, FS: 1, SF: 2, SS: 3 };
    const byB = new Map(); let dupPair = 0;
    M.links.list.forEach(l => { if (!byB.has(l.b)) byB.set(l.b, new Map()); const m = byB.get(l.b); if (m.has(l.a)) { dupPair++; return; } m.set(l.a, l); });
    const B = (P.baseline && P.baseline.t) || {};
    const offP = MODE_OFF((P.info && P.info.cal) || 'all').length;
    /* ردیف اول برنامه خودِ پروژه است (گره‌ی ۰ در MS Project)؛ سطح و شماره‌ی بقیه نسبت به آن */
    const lv0 = T[0].lvl | 0, w0 = String(C[0].wbs || ''), onum = w => { w = String(w || ''); return w0 && w.indexOf(w0 + '.') === 0 ? w.slice(w0.length + 1) : w; };
    /* ترتیب ردیف‌ها: نقطه‌ی عطف «پایان گروه» آخرین زیرمجموعه‌ی همان گروه */
    const order = [], vAfter = new Map();
    (M.links.virt || []).forEach(v => { const e = blockEnd(P, v.j) - 1; if (!vAfter.has(e)) vAfter.set(e, []); vAfter.get(e).push(v); });
    vAfter.forEach(L => L.sort((p, q) => T[q.j].lvl - T[p.j].lvl)); /* گروه درونی‌تر اول */
    T.forEach((t, i) => { order.push(i); (vAfter.get(i) || []).forEach(v => order.push(v.vi)); });
    let seq = 0;
    const tasks = order.map(i => {
      const isV = i >= T.length, a = M.A[i], t = isV ? a.t : T[i], c = isV ? null : C[i], sum = !isV && (i === 0 || c.sum);
      const wbs = isV ? xe(onum(C[a.par].wbs) + '.' + (C[a.par].kids.length + 1)) : i === 0 ? '0' : xe(onum(c.wbs)), lvl = isV ? Math.max(1, T[a.par].lvl - lv0 + 1) : i === 0 ? 0 : Math.max(1, t.lvl - lv0);
      let x = '<Task><UID>' + i + '</UID><ID>' + (seq++) + '</ID><Name>' + xe(i === 0 ? (P.info.name || t.name) : t.name) + '</Name><Type>1</Type><IsNull>0</IsNull><WBS>' + wbs + '</WBS><OutlineNumber>' + wbs + '</OutlineNumber><OutlineLevel>' + lvl + '</OutlineLevel>';
      if (sum) {
        const fc = M.mode === 'status', s0 = fc && c.xs != null ? c.xs : c.es, f0 = fc && c.xf != null ? c.xf : c.ef;
        x += '<Start>' + xdt(s0) + '</Start><Finish>' + xdt(f0, '17:00') + '</Finish><Duration>' + dur(Math.max(1, f0 - s0 + 1)) + '</Duration><DurationFormat>7</DurationFormat><Milestone>0</Milestone><Summary>1</Summary><PercentComplete>' + Math.round((c.eff || 0) * 100) + '</PercentComplete><ConstraintType>0</ConstraintType>';
      } else {
        const sH = a.fin ? '17:00' : '08:00', fH = a.ms && !a.fin ? '08:00' : '17:00', pct = a.done ? 100 : a.active ? Math.min(99, Math.round(a.pct * 100)) : 0;
        x += '<Start>' + xdt(a.es, sH) + '</Start><Finish>' + xdt(a.ef, fH) + '</Finish><Duration>' + dur(a.dur) + '</Duration><DurationFormat>7</DurationFormat><Milestone>' + (a.ms ? 1 : 0) + '</Milestone><Summary>0</Summary><PercentComplete>' + pct + '</PercentComplete>';
        if (a.done || a.active) x += '<ActualStart>' + xdt(a.as, sH) + '</ActualStart>';
        if (a.done) x += '<ActualFinish>' + xdt(a.af, fH) + '</ActualFinish>';
        const ct = t.ct === 'ALAP' ? 1 : t.cs ? (MSC[t.ct] || 4) : 0;
        x += '<ConstraintType>' + ct + '</ConstraintType>' + (t.cal ? '<CalendarUID>' + cid(t.cal) + '</CalendarUID>' : '') + (t.cs && ct > 1 ? '<ConstraintDate>' + xdt(iso2dn(t.cs), /^(FNET|FNLT|FO|MF)$/.test(t.ct || '') ? '17:00' : '08:00') + '</ConstraintDate>' : '');
      }
      if (t.it) x += '<Notes>' + xe('ردیف قرارداد: ' + t.it) + '</Notes>';
      if (!sum) (byB.get(i) || new Map()).forEach(l => { x += '<PredecessorLink><PredecessorUID>' + l.a + '</PredecessorUID><Type>' + LT[l.t] + '</Type><CrossProject>0</CrossProject><LinkLag>' + Math.round(l.lag * 4800) + '</LinkLag><LagFormat>7</LagFormat></PredecessorLink>'; });
      if (i > 0) x += '<ExtendedAttribute><FieldID>188743731</FieldID><Value>' + xe(t.id) + '</Value></ExtendedAttribute>';
      const b = !sum && !isV && B[t.id]; if (b) x += '<Baseline><Number>0</Number><Start>' + xdt(b[0]) + '</Start><Finish>' + xdt(b[1], '17:00') + '</Finish><Duration>' + dur(b[2] != null ? b[2] : b[1] - b[0] + 1) + '</Duration></Baseline>';
      return x + '</Task>';
    }).join('');
    const s0 = M.st, f0 = M.fin, wd = 7 - offP;
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>' + xe(P.info.name) + '</Name><Title>' + xe(P.info.name) + '</Title><Company>' + xe(P.info.contractor || '') + '</Company>'
      + '<ScheduleFromStart>1</ScheduleFromStart><StartDate>' + xdt(s0) + '</StartDate><FinishDate>' + xdt(f0, '17:00') + '</FinishDate><CalendarUID>1</CalendarUID><DefaultStartTime>08:00:00</DefaultStartTime><DefaultFinishTime>17:00:00</DefaultFinishTime>'
      + '<MinutesPerDay>480</MinutesPerDay><MinutesPerWeek>' + 480 * wd + '</MinutesPerWeek><DaysPerMonth>' + Math.round(wd * 52 / 12) + '</DaysPerMonth><DurationFormat>7</DurationFormat><WeekStartDay>6</WeekStartDay>'
      + (M.mode === 'status' ? '<StatusDate>' + xdt(M.DD - 1, '17:00') + '</StatusDate><CurrentDate>' + xdt(M.DD - 1, '08:00') + '</CurrentDate>' : '<CurrentDate>' + xdt(M.st) + '</CurrentDate>')
      + '<ExtendedAttributes><ExtendedAttribute><FieldID>188743731</FieldID><FieldName>Text1</FieldName><Alias>Activity ID</Alias></ExtendedAttribute></ExtendedAttributes>'
      + '<Calendars>' + cals.map(calX).join('') + '</Calendars><Tasks>' + tasks + '</Tasks></Project>';
    return { xml, dupPair, M };
  }

  /* ---------- پنجره‌ی خروجی ---------- */
  function infoLines(M) {
    const L = M.links, e = M.est.as + M.est.af;
    return [
      M.np ? 'برنامه‌ی پایه بدون پیشرفت: تاریخ داده (Data Date) آغاز پروژه، <b>' + fmtD(M.DD) + '</b>؛ پیشرفت ثبت‌شده در این فایل نمی‌آید.' : M.prog ? 'تاریخ داده (Data Date): <b>' + fmtD(M.DD) + '</b>' + (M.DD > S.asOf + 1 ? ' — یک روز بعد از آخرین تاریخ واقعیِ ثبت‌شده (بعد از تاریخ وضعیت)' : ' — روز بعد از تاریخ وضعیت') + '؛ ' + dg(M.prog) + ' فعالیت پیشرفت دارد.' : '',
      dg(M.w) + ' گره‌ی WBS، ' + dg(M.n) + ' فعالیت و ' + dg(L.list.length) + ' رابطه.',
      L.fromSum ? dg(L.fromSum) + ' رابطه که پیش‌نیازش یک گروه (خلاصه) است، به فعالیت‌های پایانیِ همان گروه (برای SS به نخستین فعالیت) وصل شد؛ در P6 گروه‌های WBS رابطه ندارند.' + ((L.virt || []).length ? ' برای ' + dg(L.virt.length) + ' گروه که پیش‌نیاز چند فعالیت‌اند، یک نقطه‌ی عطف «پایان …» درون همان گروه آمده تا روابط تکثیر نشوند.' : '') : '',
      e ? dg(e) + ' تاریخ واقعی که ثبت نشده بود، با همان برآوردی آمد که برنامه برای محاسبه‌ی پیشرفت به کار می‌برد.' : '',
      L.onSum ? dg(L.onSum) + ' پیش‌نیاز که روی خودِ ردیف گروه نوشته شده و در زمان‌بندی همین برنامه هم اثری ندارد، منتقل نشد.' : '',
      L.bad ? dg(L.bad) + ' رابطه با گروهِ بالادستِ خود فعالیت (حلقه) منتقل نشد.' : ''
    ].filter(Boolean);
  }
  const L = x => '<bdi dir="ltr">' + x + '</bdi>';
  function dlgBody(M) {
    const ver = pref('ver', DEF_VER), enc = pref('enc', 'cp1256'), po = !!(S.P.info && S.P.info.oos === 'po');
    /* بدون پیشرفت: تاریخ داده آغاز پروژه (برنامه همان‌طور که هست) یا روز بعد از تاریخ وضعیت (کارها بعد از امروز) */
    const dd = M.prog || M.np ? '' : fld('تاریخ داده (Data Date)', '<select id="p6DD"><option value="start" selected>آغاز پروژه، ' + fmtD(M.st) + ' — برنامه همان‌طور که هست (برای ارسال برنامه)</option><option value="status">روز بعد از تاریخ وضعیت، ' + fmtD(S.asOf + 1) + ' — کارهای مانده از فردا</option></select>', 'هنوز پیشرفتی ثبت نشده است. برای ارسال برنامه‌ی پایه، تاریخ داده همان آغاز پروژه است تا P6 با F9 برنامه را جابه‌جا نکند.', 'mb8');
    return '<ul class="hint" style="line-height:1.9;margin:0 0 10px;padding-inline-start:18px">' + infoLines(M).map(x => '<li>' + x + '</li>').join('') + '</ul>' + dd
      + '<div class="grid g2">' + fld('نسخه‌ی Primavera P6 شما', '<select id="p6Ver">' + VERS.map(v => '<option' + (v === ver ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>', 'P6 فایلی را که نسخه‌اش از خودش بالاتر است وارد نمی‌کند. فایل نسخه‌ی پایین‌تر در P6 جدیدتر باز می‌شود؛ اگر نسخه را نمی‌دانید ' + DEF_VER + ' بماند.')
      + fld('کدگذاری نام‌ها', '<select id="p6Enc"><option value="cp1256"' + (enc === 'cp1256' ? ' selected' : '') + '>ANSI فارسی/عربی (Windows-1256)</option><option value="utf8"' + (enc === 'utf8' ? ' selected' : '') + '>UTF-8</option></select>', 'P6 فایل XER را با کدصفحه‌ی ویندوز می‌خواند. اگر «Language for non-Unicode programs» ویندوز فارسی است، Windows-1256 درست است.') + '</div>'
      + '<div class="hint mt8" style="line-height:2"><b>ورود در P6:</b> ' + L('File → Import → Primavera PM - (XER) → Project') + '، سپس ' + L('Create New Project') + '، انتخاب EPS و ' + L('Finish') + '. بعد ' + L('F9 (Schedule)') + ' با همین تاریخ داده و گزینه‌ی ' + L(po ? 'Progress Override' : 'Retained Logic') + ' (همان روش این برنامه).'
      + '<br>اگر نام‌ها در P6 درهم دیده شد: فایل XML را بگیرید و با ' + L('File → Import → Microsoft Project') + ' وارد کنید؛ آن فایل UTF-8 است و شناسه‌ی هر فعالیت در ' + L('Text1') + ' آمده است.'
      + '<br>برنامه‌ی مبنا در P6 یک کپی از پروژه است: پس از تأیید کارفرما با ' + L('Project → Maintain Baselines') + ' یک کپی بگیرید و با ' + L('Project → Assign Baselines') + ' آن را ' + L('Project Baseline') + ' کنید.</div>';
  }
  /* CTX.np: از فرم «ارسال برنامه‌ی پایه» — خروجی بدون پیشرفت با تاریخ داده‌ی آغاز پروژه */
  let CTX = {};
  ACT['x.xer'] = el => {
    if (!S.P || !S.R) return;
    CTX = { np: !!(el && el.dataset && el.dataset.np === '1') };
    let M; try { M = model({ noProg: CTX.np }); } catch (e) { try { errLog(e, 'p6m'); } catch (z) { /* ثبت خطا */ } return toast('آماده‌سازی خروجی انجام نشد: ' + (e.message || e), 'bad'); }
    modal({ title: 'خروجی برای Primavera P6', cls: 'mid', body: dlgBody(M), foot: '<button class="btn" data-act="modal.close">بستن</button><button class="btn" data-act="p6.xml">' + ic('dl', 14) + ' XML (MS Project)</button><button class="btn pri" data-act="x.xer.go">' + ic('dl', 14) + ' دانلود XER</button>' });
  };
  const fname = sfx => { let n = String(S.P.info.code || S.P.info.name || 'project').replace(/[\\/:*?"<>|]+/g, '-').trim(); if (n.length > 90) n = n.slice(0, 90).replace(/\s+\S*$/, ''); return n + ' - ' + sfx; };
  ACT['x.xer.go'] = async () => {
    const ver = ($('#p6Ver') || {}).value || pref('ver', DEF_VER), enc = ($('#p6Enc') || {}).value || pref('enc', 'cp1256'); setPref('ver', ver); setPref('enc', enc);
    let x; try { x = xerBuild({ ver, M: model({ dd: ($('#p6DD') || {}).value, noProg: CTX.np }) }); } catch (e) { try { errLog(e, 'xer'); } catch (z) { /* ثبت خطا */ } return toast('ساخت فایل XER انجام نشد: ' + (e.message || e), 'bad'); }
    const chk = xerCheck(x.txt);
    if (chk.bad.length) { try { errLog(new Error('xer: ' + chk.bad.slice(0, 6).join(' | ')), 'xerchk'); } catch (z) { /* ثبت خطا */ } return toast('فایل ساخته نشد؛ ' + dg(chk.bad.length) + ' ایراد ساختاری: ' + chk.bad.slice(0, 3).join('، '), 'bad'); }
    let data, unk = 0;
    if (enc === 'utf8') data = new Blob([x.txt], { type: 'application/octet-stream' });
    else { const u8 = cp1256(x.txt); unk = u8.unk; data = new Blob([u8], { type: 'application/octet-stream' }); }
    if (await saveFile(fname('P6 v' + ver + '.xer'), data, 'application/octet-stream')) {
      if (S.modals && S.modals.length) closeModal();
      toast('XER (نسخه‌ی ' + ver + ') ساخته شد: ' + dg(x.w) + ' گره‌ی WBS، ' + dg(x.n) + ' فعالیت، ' + dg(x.r) + ' رابطه' + (unk ? '؛ ' + dg(unk) + ' نویسه که در Windows-1256 نیست «?» شد' : '') + '. پس از ورود در P6 یک بار F9 بزنید.', 'ok');
    }
  };
  ACT['p6.xml'] = async el => {
    if (!S.P || !S.R) return;
    let x; try { x = xmlBuild({ M: model({ dd: ($('#p6DD') || {}).value, noProg: $('#p6Ver') ? CTX.np : !!(el && el.dataset && el.dataset.np === '1') }) }); } catch (e) { try { errLog(e, 'p6xml'); } catch (z) { /* ثبت خطا */ } return toast('ساخت فایل XML انجام نشد: ' + (e.message || e), 'bad'); }
    try { const d = new DOMParser().parseFromString(x.xml, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('XML نامعتبر'); } catch (e) { try { errLog(e, 'p6xmlchk'); } catch (z) { /* ثبت خطا */ } return toast('فایل XML ساخته نشد: ' + (e.message || e), 'bad'); }
    if (await saveFile(fname('MS Project.xml'), x.xml, 'application/xml')) {
      if (S.modals && S.modals.length && $('#p6Ver')) closeModal();
      toast('XML ساخته شد؛ در MS Project با Open و در P6 با Import ← Microsoft Project باز کنید' + (x.dupPair ? '. ' + dg(x.dupPair) + ' رابطه‌ی دوم میان یک جفت فعالیت (مثل SS و FF با هم) در MS Project جا نمی‌شود و فقط در XER آمده است' : ''), 'ok');
    }
  };
  try { xXer = () => xerBuild({ ver: pref('ver', DEF_VER) }); } catch (e) { /* فقط برای سازگاری */ }
  try { p6Xml = () => xmlBuild().xml; } catch (e) { /* فقط برای سازگاری */ }
  (function () { const rb = roBlock; roBlock = function (kind, key) { if (kind === 'act' && (key === 'x.xer.go' || key === 'p6.xml')) return false; return rb.apply(this, arguments); }; })();

  /* دکمه‌ی XER در نوار WBS، کنار خروجی XML */
  if (typeof viewFilter === 'function') viewFilter('wbs', h => (!S.P || h.indexOf('data-act="x.xer"') >= 0) ? h : h.replace('<button class="btn sm" data-act="p6.xml">' + ic('dl', 14) + ' خروجی XML</button>', '<button class="btn sm" data-act="x.xer">' + ic('dl', 14) + ' خروجی P6 (XER)</button><button class="btn sm" data-act="p6.xml">' + ic('dl', 14) + ' خروجی XML</button>'));

  /* ورود XER: فایل‌هایی که P6 با کدصفحه‌ی فارسی ساخته درست خوانده شوند */
  try {
    const t0 = File.prototype.text || Blob.prototype.text;
    File.prototype.text = function () {
      if (!/\.xer$/i.test(this.name || '')) return t0.call(this);
      return this.arrayBuffer().then(buf => {
        const u8 = new Uint8Array(buf), st = u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF ? 3 : 0;
        try { return new TextDecoder('utf-8', { fatal: true }).decode(u8.subarray(st)); }
        catch (e) { return new TextDecoder('windows-1256').decode(u8).replace(/ي/g, 'ی').replace(/ك/g, 'ک'); }
      });
    };
  } catch (e) { /* مرورگر قدیمی: همان خواندن پیش‌فرض */ }

  window.P6X = { model, links, xer: xerBuild, check: xerCheck, xml: xmlBuild, cp1256, calList };
})();

