
/* ====================================================================
   گزارش پیشرفت به کارفرما
   --------------------------------------------------------------------
   داشبورد و گزارش ماهانه ابزار مدیریت داخلی‌اند: زنده‌اند، هر بار از داده
   ساخته می‌شوند و اطلاعات داخلی دارند (هزینه، CPI و EAC، ریسک، مبالغ
   لایحه). گزارشی که برای کارفرما می‌رود «سند» است: شماره می‌خورد، کنترل
   پروژه محتوایش را تنظیم می‌کند، مدیر پروژه تأیید می‌کند و بعد از ارسال
   همان‌طور که فرستاده شده می‌ماند.

   برای همین گزارش یک نوع فرم مکاتبه با کارفرماست (cpr) و همه‌ی چرخه‌ی
   فرم‌ها را دارد: شماره‌گذاری، پیش‌نویس، تأیید، «ثبت ارسال»، نامه‌ی همراه
   و دبیرخانه، بایگانی نسخه‌ی امضاشده.

   · داده‌ها هنگام ساخت (و با «به‌روزرسانی از داده‌ها») در خود سند ثابت
     می‌شوند؛ اگر فردا داده‌ها عوض شوند، گزارش فرستاده‌شده عوض نمی‌شود.
   · هر بخش روشن/خاموش، عنوانش قابل تغییر و ترتیبش جابه‌جاشدنی است و متن
     مقدمه دارد. هر خانه‌ی هر جدول قابل تغییر است، هر ردیف قابل پنهان شدن،
     و ردیف دستی هم می‌شود افزود. خانه‌ای که دستی عوض شده فقط در صفحه‌ی
     ویرایش علامت می‌خورد (در چاپ نه) و مقدار سامانه را در راهنمایش نشان
     می‌دهد؛ خالی کردنش مقدار سامانه را برمی‌گرداند.
   · هزینه، CPI و EAC، سود، دستمزد، ریسک‌های داخلی و مبالغ لایحه در این
     گزارش ساخته نمی‌شوند. در بخش موانع، رویدادهای تأخیرِ اعلام‌شده بدون
     عدد روز و مبلغ می‌آیند.
   ==================================================================== */
(function () {
  'use strict';
  if (typeof FM_T !== 'object' || typeof ACT !== 'object') return;

  var TP = 'cpr';
  var LV_OPTS = ['تا سطح ۲ WBS', 'تا سطح ۳ WBS', 'تا سطح ۴ WBS'];
  FM_T[TP] = {
    n: 'گزارش پیشرفت به کارفرما', g: 'cli', c: 'RP', req: ['d1', 'd2'],
    sig: [['pc', 'تهیه‌کننده (کنترل پروژه)'], ['pm', 'مدیر پروژه']],
    f: [['to', 't', 'گیرنده'], ['d1', 'd', 'از تاریخ'], ['d2', 'd', 'تا تاریخ (تاریخ گزارش)'], ['lv', 's', 'جزئیات جدول فعالیت‌ها', LV_OPTS]]
  };

  /* ---------- بخش‌ها: [کلید، عنوان، پیش‌فرض روشن، جدول‌ها، {ed, pr} اختیاری] ---------- */
  var SECS = [
    ['sum', 'خلاصه‌ی مدیریتی', 1, []],
    ['prg', 'پیشرفت کلی پروژه', 1, ['kpi', 'tm', 'ph', 'un']],
    ['act', 'وضعیت فعالیت‌ها طبق برنامه‌ی زمان‌بندی', 1, ['act']],
    ['per', 'فعالیت‌های این دوره', 1, ['per']],
    ['ms', 'نقاط عطف', 1, ['ms']],
    ['cw', 'کارهای اجرایی انجام‌شده در دوره', 1, ['cw']],
    ['eng', 'مهندسی و مدارک', 1, ['dsc', 'trn']],
    ['prc', 'تأمین و خرید', 1, ['prc']],
    ['res', 'نیروی انسانی و ماشین‌آلات', 1, ['res']],
    ['hse', 'ایمنی، بهداشت و محیط‌زیست (HSE)', 1, ['hse']],
    ['iss', 'مسائل، موانع و اقدامات مورد نیاز از کارفرما', 1, ['iss']],
    ['nxt', 'برنامه‌ی دوره‌ی آینده', 1, ['nxt']],
    ['att', 'پیوست‌ها', 0, []]
  ];
  var SEC = {}; SECS.forEach(function (s) { SEC[s[0]] = s; });
  /* نوع خانه: t متن، p درصد (کسر)، n عدد، v انحراف محاسبه‌شده (واقعی − برنامه‌ای) */
  var COLS = {
    kpi: [['n', 'شاخص', 't'], ['v', 'مقدار', 'p']],
    tm: [['n', 'شرح', 't'], ['v', 'مقدار', 't']],
    ph: [['n', 'فاز', 't'], ['w', 'وزن', 'p'], ['plan', 'برنامه‌ای', 'p'], ['act', 'واقعی', 'p'], ['var', 'انحراف', 'v']],
    un: [['n', 'بخش', 't'], ['w', 'وزن', 'p'], ['plan', 'برنامه‌ای', 'p'], ['act', 'واقعی', 'p'], ['var', 'انحراف', 'v']],
    act: [['wbs', 'کد', 't'], ['n', 'شرح', 't'], ['w', 'وزن', 'p'], ['plan', 'برنامه‌ای', 'p'], ['act', 'واقعی', 'p'], ['var', 'انحراف', 'v'], ['bf', 'پایان طبق مبنا', 't'], ['s', 'شروع', 't'], ['f', 'پایان', 't'], ['rm', 'توضیحات', 't']],
    per: [['n', 'فعالیت', 't'], ['st', 'وضعیت', 't'], ['d', 'تاریخ', 't'], ['dp', 'پیشرفت در دوره', 'p'], ['act', 'پیشرفت تجمعی', 'p'], ['rm', 'توضیحات', 't']],
    ms: [['n', 'نقطه‌ی عطف', 't'], ['p', 'تاریخ برنامه', 't'], ['b', 'تاریخ مبنا', 't'], ['f', 'تاریخ تحقق', 't'], ['st', 'وضعیت', 't'], ['rm', 'توضیحات', 't']],
    cw: [['n', 'کار', 't'], ['u', 'واحد', 't'], ['per', 'این دوره', 'n'], ['cum', 'تجمعی', 'n'], ['tot', 'کل', 'n'], ['pct', 'پیشرفت', 'p']],
    dsc: [['n', 'دیسیپلین', 't'], ['tot', 'کل مدارک', 'n'], ['rdy', 'تهیه‌شده', 'n'], ['snt', 'ارسال‌شده', 'n'], ['apr', 'تأییدشده', 'n']],
    trn: [['no', 'ترانسمیتال', 't'], ['d', 'تاریخ ارسال', 't'], ['n', 'تعداد مدرک', 'n'], ['pur', 'هدف', 't'], ['st', 'وضعیت', 't']],
    prc: [['no', 'کد', 't'], ['n', 'قلم', 't'], ['st', 'آخرین مرحله‌ی انجام‌شده', 't'], ['d', 'تاریخ', 't'], ['nx', 'مرحله‌ی بعد', 't']],
    res: [['n', 'شرح', 't'], ['v', 'مقدار', 't']],
    hse: [['n', 'شاخص', 't'], ['v', 'مقدار', 't']],
    iss: [['n', 'موضوع', 't'], ['who', 'اقدام‌کننده', 't'], ['due', 'مهلت / تاریخ نیاز', 't'], ['st', 'وضعیت', 't']],
    nxt: [['n', 'فعالیت', 't'], ['s', 'شروع', 't'], ['f', 'پایان', 't'], ['rm', 'توضیحات', 't']]
  };
  var TCAP = { tm: 'زمان‌بندی کلی', ph: 'به تفکیک فاز', un: 'به تفکیک بخش', dsc: 'وضعیت مدارک به تفکیک دیسیپلین', trn: 'ترانسمیتال‌های ارسال‌شده در این دوره' };
  var WIDE = { n: 1, rm: 1, st: 1, nx: 1, who: 1 }, DATEC = { bf: 1, s: 1, f: 1, d: 1, b: 1, p: 1, due: 1 };
  /* تاریخ پیش‌بینی با پیشرفت (موتور زمان‌بندی)، وگرنه برنامه‌ی جاری */
  var xS = function (c) { return c.xs != null ? c.xs : c.es; }, xF = function (c) { return c.xf != null ? c.xf : c.ef; };
  /* یادداشت زیر جدول (تاریخ‌های پیش‌بینی با ستاره) */
  var FC = 'تاریخ‌های ستاره‌دار (*) پیش‌بینی‌اند؛ بقیه واقعی‌اند.';
  var TNOTE = { act: FC, ms: FC, nxt: FC };

  var r4 = function (v) { return v == null || isNaN(v) ? null : Math.round(v * 10000) / 10000; };
  var cut = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  var lvOf = function (s) { var m = String(s || '').replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }).match(/\d/); var n = m ? +m[0] : 3; return n >= 2 && n <= 5 ? n : 3; };
  var isCpr = function (f) { return !!f && f.tp === TP; };
  var safe = function (fn, d) { try { return fn(); } catch (e) { return d; } };
  var dataOk = function () { return safe(function () { return drOn() && S.dr.loaded; }, false); };
  var byDate = function (k) { return function (a, b) { return a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0; }; };
  var nz = function (s) { return String(s || '').replace(/[\s‌‏‎]+/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک'); };

  /* ---------- ساخت داده‌ها (عکس‌برداری) ---------- */
  function build(f) {
    var P = S.P, R = S.R, x = f.f || {}, d1 = x.d1, d2 = x.d2;
    if (!P || !R || !R.C || !d1 || !d2 || d1 > d2) return null;
    var e1 = iso2dn(d1), e2 = iso2dn(d2), cutD = Math.min(e2, S.asOf), cutIso = dn2iso(cutD), pre = dn2iso(e1 - 1), L = lvOf(x.lv);
    var M = safe(function () { return pmModel(); }, null), on = !!(M && M.tasks && M.tasks.size);
    var C = R.C, T = P.tasks, I = P.info || {};
    var sn = { at: Date.now(), d1: d1, d2: d2, L: L, asOf: dn2iso(S.asOf), T: {}, nb: !(P.baseline && P.baseline.t) };
    var drOk = dataOk();
    var reps = drOk ? drRepsOf(P.id).filter(function (r) { return drStatus(r).st === 'ok' && r.date <= d2; }).sort(byDate('date')) : [];
    var effR = typeof window.drClEff === 'function' ? window.drClEff : function (r) { return r; };

    /* پیشرفت کل، فازها و بخش‌ها */
    var plan2 = on ? pmAt(M, e2, 'plan') : null, act2 = on ? pmAt(M, cutD, 'act') : null, plan1 = on ? pmAt(M, e1 - 1, 'plan') : null, act1 = on ? pmAt(M, e1 - 1, 'act') : null;
    sn.T.kpi = [
      { id: 'act', n: 'پیشرفت واقعی تا تاریخ گزارش', v: r4(act2) },
      { id: 'plan', n: 'پیشرفت برنامه‌ای تا تاریخ گزارش', v: r4(plan2) },
      { id: 'var', n: 'انحراف از برنامه', v: null },
      { id: 'pact', n: 'پیشرفت واقعی در این دوره', v: on ? r4(act2 - act1) : null },
      { id: 'pplan', n: 'پیشرفت برنامه‌ای در این دوره', v: on ? r4(plan2 - plan1) : null }
    ];
    var b0 = safe(function () { return pmBase(0); }, [null, null]), c0 = C[0] || {};
    var dur = b0[0] != null && b0[1] != null ? b0[1] - b0[0] + 1 : null;
    sn.T.tm = [
      { id: 'st', n: 'تاریخ شروع پروژه', v: b0[0] != null ? fmtD(b0[0]) : '' },
      { id: 'bf', n: 'تاریخ پایان طبق برنامه‌ی مبنا', v: b0[1] != null ? fmtD(b0[1]) : '' },
      { id: 'pf', n: 'تاریخ پایان طبق برنامه‌ی جاری', v: c0.ef != null ? fmtD(c0.ef) : '' },
      { id: 'ef', n: 'تاریخ پایان پیش‌بینی‌شده (با پیشرفت فعلی)', v: xF(c0) != null ? fmtD(xF(c0)) : '' },
      { id: 'el', n: 'زمان سپری‌شده از مدت برنامه', v: dur ? dg(Math.max(0, Math.min(dur, e2 - b0[0] + 1))) + ' روز از ' + dg(dur) + ' روز (' + fmtP(Math.max(0, Math.min(1, (e2 - b0[0] + 1) / dur)), 0) + ')' : '' }
    ];
    var phs = {}, uns = {}, pl = new Map(), ac = new Map();
    if (on) M.tasks.forEach(function (o, i) {
      var p = pmPlanTask(i, e2), a = pmActTask(i, cutIso); pl.set(i, p); ac.set(i, a);
      var g = phs[o.ph] || (phs[o.ph] = { w: 0, p: 0, a: 0 }); g.w += o.w; g.p += o.w * p; g.a += o.w * a;
      var u = uns[o.u] || (uns[o.u] = { w: 0, p: 0, a: 0, ph: o.ph }); u.w += o.w; u.p += o.w * p; u.a += o.w * a;
    });
    sn.T.ph = PM_PH.filter(function (ph) { return phs[ph] && phs[ph].w; }).map(function (ph) { var g = phs[ph]; return { id: ph, n: DR_PH[ph] || ph, w: r4(g.w), plan: r4(g.p / g.w), act: r4(g.a / g.w) }; });
    sn.T.un = Object.keys(uns).filter(function (k) { return uns[k].w; }).sort(function (a, b) { return PM_PH.indexOf(uns[a].ph) - PM_PH.indexOf(uns[b].ph) || a.localeCompare(b); })
      .map(function (k) { var g = uns[k]; return { id: k, n: safe(function () { return drUnitName(k); }, k), w: r4(g.w), plan: r4(g.p / g.w), act: r4(g.a / g.w) }; });

    /* منحنی S: هفتگی، برنامه‌ای تا پایان مبنا و واقعی تا تاریخ گزارش */
    if (on) {
      var s0 = Infinity, f0 = -Infinity;
      M.tasks.forEach(function (o, i) { var b = pmBase(i); s0 = Math.min(s0, b[0]); f0 = Math.max(f0, b[1]); });
      if (isFinite(s0) && isFinite(f0)) {
        var pts = []; for (var d = s0; d <= f0 + 6; d += 7) pts.push(d);
        [cutD, e2].forEach(function (z) { if (pts.indexOf(z) < 0) pts.push(z); });
        pts.sort(function (a, b) { return a - b; });
        sn.cv = pts.map(function (d) { return [d, r4(pmAt(M, Math.min(d, f0), 'plan')), d <= cutD ? r4(pmAt(M, d, 'act')) : null]; });
        sn.cut = cutD;
      }
    }

    /* فعالیت‌ها تا سطح L: جمع وزنی فعالیت‌های اندازه‌گیری‌شده‌ی زیر هر ردیف */
    var lvl = function (i) { return String(C[i].wbs || '').split('.').length; };
    var agg = new Map();
    if (on) M.tasks.forEach(function (o, j) {
      var t = T[j], p = pl.get(j), a = ac.get(j), fin = t.af && t.af <= d2 ? t.af : null, k = j, guard = 0;
      while (k != null && k >= 0 && guard++ < 40) {
        var g = agg.get(k) || { w: 0, p: 0, a: 0, as: null, done: true, af: null };
        g.w += o.w; g.p += o.w * p; g.a += o.w * a;
        if (t.as && t.as <= d2 && (!g.as || t.as < g.as)) g.as = t.as;
        if (!fin) g.done = false; else if (!g.af || fin > g.af) g.af = fin;
        agg.set(k, g);
        var pk = C[k] ? C[k].par : null; k = pk == null || pk < 0 || pk === k ? null : pk;
      }
    });
    var act = [];
    for (var i = 0; i < C.length; i++) {
      var g = agg.get(i); if (!g || !g.w || !T[i]) continue;
      var lv = lvl(i); if (lv > L) continue;
      var bb = safe(function () { return pmBase(i); }, [null, null]);
      act.push({ id: T[i].id, wbs: dg(C[i].wbs), n: T[i].name, lv: lv, b: C[i].sum && lv < L ? 1 : 0, w: r4(g.w), plan: r4(g.p / g.w), act: r4(g.a / g.w),
        bf: bb[1] != null ? fmtD(bb[1]) : '', s: g.as ? fmtIso(g.as) : xS(C[i]) != null ? fmtD(xS(C[i])) + '*' : '',
        f: g.done && g.af ? fmtIso(g.af) : xF(C[i]) != null ? fmtD(xF(C[i])) + '*' : '', rm: '' });
    }
    sn.T.act = act;

    /* فعالیت‌های دوره: تکمیل‌شده و در جریان */
    var per = [], run = [];
    for (var j = 0; j < C.length; j++) {
      var t = T[j]; if (!t || C[j].sum || t.ms) continue;
      var nm = dg(C[j].wbs) + ' — ' + t.name;
      var a2 = ac.has(j) ? ac.get(j) : safe(function () { return pmActTask(j, cutIso); }, 0), a1 = safe(function () { return pmActTask(j, pre); }, 0);
      if (t.af && t.af >= d1 && t.af <= d2) per.push({ id: t.id, k: 'done', n: nm, st: 'تکمیل شد', d: fmtIso(t.af), dp: r4(Math.max(0, 1 - a1)), act: 1, rm: '', _d: t.af });
      else if (t.as && t.as <= d2 && (!t.af || t.af > d2) && a2 > 0) run.push({ id: t.id, k: 'run', n: nm, st: t.as >= d1 ? 'شروع شد و در جریان است' : 'در جریان', d: fmtIso(t.as), dp: r4(Math.max(0, a2 - a1)), act: r4(a2), rm: '', _d: t.as });
    }
    per.sort(byDate('_d')); run.sort(byDate('_d'));
    sn.T.per = per.concat(run).map(function (r) { delete r._d; return r; });

    /* نقاط عطف */
    sn.T.ms = [];
    T.forEach(function (t, i) {
      if (!t.ms || !C[i] || C[i].sum) return; var c = C[i], b = pmBase(i)[1], done = t.af && t.af <= d2;
      sn.T.ms.push({ id: t.id, n: t.name, p: c.ef != null ? fmtD(c.ef) : '', b: b != null ? fmtD(b) : '', f: done ? fmtIso(t.af) : xF(c) != null ? fmtD(xF(c)) + '*' : '', fi: done ? t.af : '', st: done ? 'محقق شد' : c.ef != null && c.ef < e2 ? 'موعد گذشته' : 'در پیش', rm: '' });
    });

    /* کارهای اجرایی و مدارک از گزارش‌های روزانه‌ی تأییدشده (با تصمیم‌های پذیرفته‌شده‌ی کارفرما) */
    var perQ = new Map(), cumQ = new Map(), stg = new Map();
    reps.forEach(function (r0) {
      var r = safe(function () { return effR(r0); }, r0) || r0;
      (r.wk || []).forEach(function (e) { if (!e.w) return; var v = +e.v || 0; if (!v) return; cumQ.set(e.w, (cumQ.get(e.w) || 0) + v); if (r.date >= d1) perQ.set(e.w, (perQ.get(e.w) || 0) + v); });
      (r.dk || []).forEach(function (e) { if (e.d && e.stg) stg.set(e.d, e.stg); });
    });
    sn.T.cw = [];
    (P.cw || []).forEach(function (it) {
      var v = perQ.get(it.id); if (!v) return; var c = cumQ.get(it.id) || 0, q = +it.q || 0;
      sn.T.cw.push({ id: it.id, n: it.ti, u: it.u || '', per: r4(v), cum: r4(c), tot: q || null, pct: q ? r4(Math.min(1, c / q)) : null });
    });

    var dsc = {};
    (P.mdr || []).forEach(function (d) {
      var k = d.dc || 'GN', o = dsc[k] || (dsc[k] = { tot: 0, rdy: 0, snt: 0, apr: 0 }); o.tot++;
      var set = (P.dr && P.dr[safe(function () { return drDocSet(d); }, 'est')]) || [], rk = window.TRD ? safe(function () { return TRD.readyKey(P, d); }, '') : '';
      var ri = set.findIndex(function (s) { return s.k === rk; }), si = set.findIndex(function (s) { return s.k === stg.get(d.id); });
      var sent = safe(function () { return dcxSends(d).some(function (s) { return s.date && s.date <= d2; }); }, false);
      if (sent || (ri >= 0 && si >= ri)) o.rdy++;
      if (sent) o.snt++;
      if (safe(function () { var D = dcxDocState(d); return D.final && (!D.last || !D.last.date || D.last.date <= d2); }, false)) o.apr++;
    });
    sn.T.dsc = Object.keys(dsc).sort().map(function (k) { var o = dsc[k]; return { id: k, n: safe(function () { return drDiscName(k); }, k), tot: o.tot, rdy: o.rdy, snt: o.snt, apr: o.apr }; });
    var stTxt = function (fx) {
      var s = fmStatus(fx);
      if (s.r && s.r.code) return String(FM_CODE[s.r.code] || 'پاسخ داده شد');
      return s.st === 'late' ? 'در انتظار پاسخ — مهلت گذشته' : s.st === 'sent' ? 'در انتظار پاسخ' : s.st === 'cl' ? 'پاسخ داده شد' : (FM_ST[s.st] || [''])[0];
    };
    sn.T.trn = [];
    safe(function () {
      S.fm.forms.forEach(function (fx, key) {
        if (fx.pid !== P.id || fx.tp !== 'tr' || fx.cx || !fx.sent || fx.sent.date < d1 || fx.sent.date > d2) return;
        sn.T.trn.push({ id: key, no: fx.no || '', d: fmtIso(fx.sent.date), n: fmRowsOf(fx, 'docs').filter(function (r) { return r.doc; }).length, pur: String((fx.f || {}).pur || '').split(' — ')[0], st: stTxt(fx), _d: fx.sent.date });
      });
    });
    sn.T.trn.sort(byDate('_d')).forEach(function (r) { delete r._d; });

    /* تأمین و خرید: آخرین مرحله‌ی انجام‌شده تا تاریخ گزارش */
    sn.T.prc = [];
    (P.pit || []).filter(function (it) { return !it.k; }).forEach(function (it) {
      var ss = safe(function () { return S.dr.pitSt.get(it.id); }, null) || [], last = -1, ld = '';
      ss.forEach(function (d, k) { if (d && d <= d2 && k > last) { last = k; ld = d; } });
      var tot = safe(function () { return drPitGroups(P, it).reduce(function (a, g) { return Math.max(a, g.o + (g.s || []).length); }, 0); }, 0);
      sn.T.prc.push({ id: it.id, no: it.no || '', n: it.ti || '', st: last >= 0 ? safe(function () { return drPitSN(P, it, last); }, '') : 'شروع نشده', d: ld ? fmtIso(ld) : '', nx: last + 1 < tot ? safe(function () { return drPitSN(P, it, last + 1); }, '') : '—' });
    });

    /* نیروی انسانی، ماشین‌آلات و HSE */
    var days = 0, sum = 0, own = 0, sub = 0, mx = 0, eqs = 0;
    if (drOk) for (var d0 = e1; d0 <= cutD; d0++) {
      var D = safe(function () { return dashDay(dn2iso(d0)); }, null); if (!D || !D.reps) continue;
      days++; sum += D.tot; own += D.own + D.ofc; sub += D.sub; mx = Math.max(mx, D.tot);
      if (D.eq) D.eq.forEach(function (o) { eqs += +o.n || 1; });
    }
    var avg = function (v, dec) { return days ? fmtN(v / days, dec || 0) : '—'; };
    sn.T.res = [
      { id: 'avg', n: 'میانگین نفرات حاضر در روز', v: avg(sum) },
      { id: 'own', n: 'میانگین نفرات پیمانکار (مستقیم و غیرمستقیم)', v: avg(own) },
      { id: 'sub', n: 'میانگین نفرات پیمانکاران جزء', v: avg(sub) },
      { id: 'max', n: 'بیشترین نفرات در یک روز', v: days ? fmtN(mx, 0) : '—' },
      { id: 'md', n: 'جمع نفر-روز دوره', v: days ? fmtN(sum, 0) : '—' },
      { id: 'eq', n: 'میانگین ماشین‌آلات فعال در روز', v: avg(eqs, 1) },
      { id: 'days', n: 'روزهای کاری گزارش‌شده در دوره', v: dg(days) }
    ];
    var H = drOk ? safe(function () { return drHseData(d1, d2); }, null) : null, HA = drOk ? safe(function () { return drHseData('', d2); }, null) : null, HT = H && H.T;
    sn.T.hse = [
      { id: 'mh', n: 'نفر-ساعت کار دوره', v: HT ? fmtN(HT.mh, 0) : '—' },
      { id: 'inc', n: 'حادثه', v: HT ? dg(HT.inc) : '—' },
      { id: 'nm', n: 'شبه‌حادثه', v: HT ? dg(HT.nm) : '—' },
      { id: 'lti', n: 'حادثه‌ی منجر به از کار افتادگی (LTI)', v: HT ? dg(HT.ltic) : '—' },
      { id: 'ltd', n: 'روزهای کاری از دست رفته', v: HT ? dg(HT.lti) : '—' },
      { id: 'free', n: 'روزهای بدون حادثه‌ی منجر به از کار افتادگی تا تاریخ گزارش', v: HA ? (HA.lastLti ? dg(Math.max(0, e2 - iso2dn(HA.lastLti))) + ' روز' : 'از شروع پروژه') : '—' }
    ];

    /* موانع و اقدامات لازم از کارفرما (پیشنهاد از داده‌ها؛ بدون عدد روز و مبلغ) */
    var iss = [], irs = [];
    safe(function () {
      S.fm.forms.forEach(function (fx, key) {
        if (fx.pid !== P.id || fx.cx || !fx.sent || fx.sent.date > d2 || ['rf', 'tr', 'ma', 'mt', 'ir', 'pa'].indexOf(fx.tp) < 0) return;
        var s = fmStatus(fx); if (s.st !== 'sent' && s.st !== 'late') return;
        var xx = fx.f || {}, due = fx.tp === 'rf' && xx.need ? iso2dn(xx.need) : fmDue(fx), no = fx.no || '';
        var row = { id: 'f:' + key, who: 'کارفرما / مشاور', due: due != null ? fmtD(due) : '', st: due != null && due < e2 ? 'مهلت پاسخ گذشته' : 'در انتظار پاسخ', _d: due == null ? 1e9 : due };
        if (fx.tp === 'ir') { row.n = 'بازدید و تحویل کار ' + no + (xx.cw ? ' — ' + safe(function () { return (drCwOf(xx.cw) || {}).ti || ''; }, '') : ''); irs.push(row); return; }
        row.n = fx.tp === 'rf' ? 'پاسخ به درخواست اطلاعات فنی ' + no + (xx.subj ? ' — ' + cut(xx.subj, 120) : '')
          : fx.tp === 'tr' ? 'بررسی و اعلام نظر بر ' + dg(fmRowsOf(fx, 'docs').filter(function (r) { return r.doc; }).length) + ' مدرک ترانسمیتال ' + no
            : fx.tp === 'ma' ? 'تأیید مصالح و سازنده ' + no + (xx.mat ? ' — ' + cut(xx.mat, 120) : '')
              : fx.tp === 'mt' ? 'تأیید روش اجرا ' + no + (xx.subj ? ' — ' + cut(xx.subj, 120) : '')
                : 'بازدید و تحویل موقت ' + no;
        iss.push(row);
      });
    });
    if (irs.length > 6) { irs.sort(function (a, b) { return a._d - b._d; }); iss.push({ id: 'f:ir', n: dg(irs.length) + ' درخواست بازدید و تحویل کار (IR) در انتظار بازدید یا پاسخ', who: 'کارفرما / مشاور', due: irs[0].due, st: irs.some(function (r) { return r.st === 'مهلت پاسخ گذشته'; }) ? 'برخی مهلت‌ها گذشته' : 'در انتظار پاسخ', _d: irs[0]._d }); }
    else iss = iss.concat(irs);
    safe(function () {
      var cli = [I.employer, I.consultant].map(nz).filter(Boolean);
      S.ltr.L.forEach(function (l) {
        if (l.pid !== P.id || l.kind !== 'out' || l.st !== 'sent' || !l.needResp || l.respGot || !ltSees(l)) return;
        if ((l.links || []).some(function (k) { return k.t === 'fm'; })) return; /* نامه‌ی همراه فرم: خود فرم در فهرست هست */
        var sd = (l.sent || {}).date || l.date || ''; if (sd && sd > d2) return;
        var o = nz((l.to || {}).org); if (cli.length && !(o && cli.some(function (c) { return o.indexOf(c) >= 0 || c.indexOf(o) >= 0; }))) return;
        var due = l.due ? iso2dn(l.due) : null;
        iss.push({ id: 'l:' + l.id, n: 'پاسخ به نامه‌ی شماره‌ی ' + dg(l.no || '') + (l.subj ? ' — ' + cut(l.subj, 120) : ''), who: (l.to || {}).org || 'کارفرما', due: due != null ? fmtD(due) : '', st: due != null && due < e2 ? 'مهلت پاسخ گذشته' : 'در انتظار پاسخ', _d: due == null ? 1e9 : due });
      });
    });
    safe(function () {
      (P.delays || []).forEach(function (d) {
        if (['emp', 'cons', 'gov'].indexOf(d.cat) < 0 || !dlNotified(d) || ['accepted', 'partial', 'rejected'].indexOf(d.stat) >= 0) return;
        if ((d.from || d.date || '') > d2) return;
        var going = !d.to || d.to > d2;
        iss.push({ id: 'd:' + d.id, n: (going ? 'رفع مانع: ' : 'اعلام نظر درباره‌ی رویداد اعلام‌شده: ') + dlTitle(d) + (d.notifRef ? ' (نامه‌ی ' + d.notifRef + ')' : ''), who: d.cat === 'cons' ? 'مشاور / کارفرما' : 'کارفرما', due: '', st: going ? 'باز' : 'در انتظار پاسخ', _d: 1e9 });
      });
    });
    safe(function () {
      if (typeof stpL !== 'function') return;
      stpL().forEach(function (s) {
        if (['emp', 'cons', 'gov'].indexOf(s.cat) < 0 || !s.start || s.start > d2) return;
        var z = stpSt(s); if (z.st === 'void' || (z.st === 'closed' && z.end && z.end <= d2)) return;
        iss.push({ id: 's:' + s.au + '|' + s.fid, n: 'رفع توقف کار ' + stpNo(s) + (s.note ? ': ' + cut(s.note, 120) : '') + ' — از ' + fmtIso(s.start), who: DR_STP_CAT[s.cat] || 'کارفرما', due: '', st: 'باز', _d: 1e9 });
      });
    });
    sn.T.iss = iss.sort(function (a, b) { return a._d - b._d; }).map(function (r) { delete r._d; return r; });

    /* دوره‌ی آینده: کارهای تمام‌نشده‌ای که در دوره‌ای هم‌اندازه‌ی همین دوره برنامه دارند، جمع‌شده تا سطح L */
    var len = Math.max(7, Math.min(92, e2 - e1 + 1)), nxE = e2 + len, nxm = new Map();
    for (var k2 = 0; k2 < C.length; k2++) {
      var c2 = C[k2], t2 = T[k2]; if (!t2 || c2.sum || (t2.af && t2.af <= d2) || xS(c2) == null || xF(c2) == null) continue;
      if (xS(c2) > nxE || xF(c2) < e2 + 1) continue;
      var up = k2, gd = 0; while (lvl(up) > L && C[up].par != null && C[up].par >= 0 && gd++ < 40) up = C[up].par;
      var started = t2.as && t2.as <= d2, sd = started ? iso2dn(t2.as) : xS(c2);
      var o2 = nxm.get(up) || { i: up, s: sd, sa: started, f: xF(c2) };
      if (sd < o2.s) { o2.s = sd; o2.sa = started; } if (xF(c2) > o2.f) o2.f = xF(c2);
      nxm.set(up, o2);
    }
    sn.T.nxt = [...nxm.values()].sort(function (a, b) { return a.i - b.i; }).map(function (o) {
      return { id: T[o.i].id, n: dg(C[o.i].wbs) + ' — ' + T[o.i].name, lv: lvl(o.i), s: fmtD(o.s) + (o.sa ? '' : '*'), f: fmtD(o.f) + '*', rm: '' };
    });
    sn.nx = nxE;
    return sn;
  }

  /* ---------- سند گزارش ---------- */
  function repNew() {
    var on = {}; SECS.forEach(function (s) { on[s[0]] = !!s[2]; });
    return { v: 1, ord: SECS.map(function (s) { return s[0]; }), on: on, t: {}, x: {}, ov: {}, hide: {}, add: {}, snap: null };
  }
  function repOf(f) {
    var r = f.rep || (f.rep = repNew());
    ['on', 't', 'x', 'ov', 'hide', 'add'].forEach(function (k) { if (!r[k] || typeof r[k] !== 'object' || Array.isArray(r[k])) r[k] = {}; });
    if (!Array.isArray(r.ord)) r.ord = SECS.map(function (s) { return s[0]; });
    r.ord = r.ord.filter(function (k, i) { return SEC[k] && r.ord.indexOf(k) === i; });
    /* بخش تازه (در نسخه‌ی بعدی برنامه) پشت بخش قبلی خودش می‌نشیند */
    SECS.forEach(function (s, i) {
      if (r.ord.indexOf(s[0]) >= 0) return;
      var j = i - 1; while (j >= 0 && r.ord.indexOf(SECS[j][0]) < 0) j--;
      r.ord.splice(j >= 0 ? r.ord.indexOf(SECS[j][0]) + 1 : 0, 0, s[0]);
      if (r.on[s[0]] === undefined) r.on[s[0]] = !!s[2];
    });
    return r;
  }
  var title = function (rep, k) { return String(rep.t[k] || '').trim() || SEC[k][1]; };
  var sysRows = function (rep, tk) { return (rep.snap && rep.snap.T && rep.snap.T[tk]) || []; };
  var usrRows = function (rep, tk) { return rep.add[tk] || []; };
  var okey = function (tk, id, c) { return tk + '|' + id + '|' + c; };
  var hasOv = function (rep, tk, id, c) { return Object.prototype.hasOwnProperty.call(rep.ov, okey(tk, id, c)); };
  function val(rep, tk, row, c, usr) { return usr || !hasOv(rep, tk, row.id, c) ? row[c] : rep.ov[okey(tk, row.id, c)]; }
  var num = function (v) { return v == null || v === '' || isNaN(+v) ? null : +v; };
  /* مقدار مؤثر یک خانه (با اعمال تغییر دستی)؛ انحراف از دو ستون دیگر حساب می‌شود */
  function eff(rep, tk, row, c, usr) {
    if (tk === 'kpi' && row.id === 'var' && c === 'v') {
      var rows = sysRows(rep, 'kpi'), A = rows.find(function (r) { return r.id === 'act'; }), Pn = rows.find(function (r) { return r.id === 'plan'; });
      var av = A ? num(val(rep, 'kpi', A, 'v')) : null, pv = Pn ? num(val(rep, 'kpi', Pn, 'v')) : null; return av == null || pv == null ? null : av - pv;
    }
    if (c === 'var') { var a = num(val(rep, tk, row, 'act', usr)), p = num(val(rep, tk, row, 'plan', usr)); return a == null || p == null ? null : a - p; }
    return val(rep, tk, row, c, usr);
  }
  var isComp = function (tk, row, col) { return col[2] === 'v' || (tk === 'kpi' && row.id === 'var' && col[0] === 'v'); };
  var isNumC = function (col) { return col[2] === 'p' || col[2] === 'n' || col[2] === 'v'; };
  function show(t, v) {
    if (v == null || v === '') return '';
    if (t === 'v') return isNaN(+v) ? esc(String(v)) : (Math.abs(+v) < 0.0005 ? '' : +v > 0 ? '+' : '−') + esc(fmtP(Math.abs(+v), 1));
    if (t === 'p') return isNaN(+v) ? esc(String(v)) : esc(fmtP(+v, 1));
    if (t === 'n') return isNaN(+v) ? esc(String(v)) : esc(fmtN(+v, Number.isInteger(+v) ? 0 : 2));
    return esc(String(v));
  }
  /* ردیف‌های قابل نمایش (پنهان‌ها حذف، ردیف‌های دستی در انتها) */
  function visRows(rep, tk) {
    var out = [];
    sysRows(rep, tk).forEach(function (row) { if (!rep.hide[tk + '|' + row.id]) out.push({ row: row, usr: false }); });
    usrRows(rep, tk).forEach(function (row) { if (!rep.hide[tk + '|' + row.id]) out.push({ row: row, usr: true }); });
    return out;
  }

  /* ---------- نمودارها (رنگ صریح تا در چاپ هم درست بیاید) ---------- */
  function svgCurve(rep, W, H) {
    var sn = rep.snap; if (!sn || !sn.cv || sn.cv.length < 2) return '';
    W = W || 680; H = H || 220;
    var cv = sn.cv.map(function (p) { return [p[0], p[1], p[2]]; });
    /* اگر عدد پیشرفت واقعی کل دستی عوض شده، نقطه‌ی تاریخ گزارش همان را نشان می‌دهد */
    var A = sysRows(rep, 'kpi').find(function (r) { return r.id === 'act'; }), av = A ? num(val(rep, 'kpi', A, 'v')) : null;
    if (av != null) { var last = -1; cv.forEach(function (p, i) { if (p[2] != null) last = i; }); if (last >= 0) cv[last][2] = av; }
    var x0 = cv[0][0], x1 = cv[cv.length - 1][0], X = function (d) { return 36 + (d - x0) / Math.max(1, x1 - x0) * (W - 50); }, Y = function (v) { return H - 26 - Math.max(0, Math.min(1, v)) * (H - 44); };
    var line = function (k, col, dash) { var p = cv.filter(function (o) { return o[k] != null; }).map(function (o) { return X(o[0]).toFixed(1) + ',' + Y(o[k]).toFixed(1); }).join(' '); return p ? '<polyline points="' + p + '" fill="none" stroke="' + col + '" stroke-width="2.2"' + (dash ? ' stroke-dasharray="5 4"' : '') + '/>' : ''; };
    var grid = [0, .25, .5, .75, 1].map(function (v) { return '<line x1="36" x2="' + (W - 14) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#D9DEE3" stroke-width=".7"/><text x="31" y="' + (Y(v) + 3) + '" font-size="9" text-anchor="end" fill="#6B7480">' + dg(Math.round(v * 100)) + '٪</text>'; }).join('');
    var ticks = '', n = 5; for (var i = 0; i <= n; i++) { var d = Math.round(x0 + (x1 - x0) * i / n); ticks += '<line x1="' + X(d) + '" x2="' + X(d) + '" y1="' + (H - 26) + '" y2="' + (H - 22) + '" stroke="#9AA5B1"/><text x="' + X(d) + '" y="' + (H - 10) + '" font-size="9" text-anchor="' + (i === 0 ? 'start' : i === n ? 'end' : 'middle') + '" fill="#6B7480">' + fmtD(d, 'my') + '</text>'; }
    var cx = X(sn.cut != null ? sn.cut : x1), cl = sn.cut != null ? fmtD(sn.cut) : '';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;direction:ltr" role="img" aria-label="منحنی S پیشرفت فیزیکی">' + grid + ticks
      + '<line x1="' + cx + '" x2="' + cx + '" y1="12" y2="' + (H - 26) + '" stroke="#C98A00" stroke-dasharray="3 3"/><text x="' + cx + '" y="9" font-size="9" text-anchor="middle" fill="#9A6A00">' + cl + '</text>'
      + line(1, '#8A97A3', 1) + line(2, '#4B2A7B') + '</svg>'
      + '<div class="cpr-leg"><span style="color:#4B2A7B">━ واقعی</span><span style="color:#6B7480">┅ برنامه‌ای</span><span style="color:#9A6A00">┆ تاریخ گزارش</span></div>';
  }
  /* میله‌های افقی راست‌به‌چپ: برچسب در راست، میله به سمت چپ */
  function svgBars(rep, tk) {
    var rows = visRows(rep, tk); if (!rows.length) return '';
    var W = 680, rh = 26, H = rows.length * rh + 14, lw = 200, x0 = W - lw - 8, span = x0 - 70, h = '';
    rows.forEach(function (o, i) {
      var y = 7 + i * rh, p = Math.max(0, Math.min(1, num(eff(rep, tk, o.row, 'plan', o.usr)) || 0)), a = Math.max(0, Math.min(1, num(eff(rep, tk, o.row, 'act', o.usr)) || 0));
      h += '<text x="' + (W - 6) + '" y="' + (y + 13) + '" font-size="10" text-anchor="end" fill="#26303A">' + esc(cut(eff(rep, tk, o.row, 'n', o.usr), 36)) + '</text>'
        + '<rect x="' + (x0 - p * span).toFixed(1) + '" y="' + (y + 2) + '" width="' + (p * span).toFixed(1) + '" height="8" fill="#C9D1D9"/>'
        + '<rect x="' + (x0 - a * span).toFixed(1) + '" y="' + (y + 11) + '" width="' + (a * span).toFixed(1) + '" height="8" fill="#4B2A7B"/>'
        + '<text x="' + (x0 - p * span - 4).toFixed(1) + '" y="' + (y + 9.5) + '" font-size="8" text-anchor="end" fill="#6B7480">' + fmtP(p, 0) + '</text>'
        + '<text x="' + (x0 - a * span - 4).toFixed(1) + '" y="' + (y + 18.5) + '" font-size="8" text-anchor="end" fill="#4B2A7B">' + fmtP(a, 0) + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;direction:ltr" role="img" aria-label="پیشرفت برنامه‌ای و واقعی">' + h + '</svg>'
      + '<div class="cpr-leg"><span style="color:#4B2A7B">■ واقعی</span><span style="color:#8A97A3">■ برنامه‌ای</span></div>';
  }

  /* ---------- چاپ ---------- */
  var PCSS = '<style>.cpr-p .cpr-cap{font-size:10px;font-weight:700;color:#3d4a55;margin:8px 0 2px}.cpr-p .cpr-leg{font-size:9px;text-align:center;color:#6B7480;margin:0 0 6px}.cpr-p .cpr-leg span{margin:0 8px}'
    + '.cpr-p tr.cpr-b td{font-weight:700;background:#f6f8f9}.cpr-p .cpr-ch{max-width:170mm;margin:4px auto}.cpr-p .cpr-tx{white-space:pre-wrap;margin:4px 0 6px;line-height:1.85}'
    + '.cpr-p h2{page-break-after:avoid}.cpr-p table{width:100%}.cpr-p tr{page-break-inside:avoid}.cpr-p .kpis .n{direction:ltr;text-align:right}.cpr-p .cpr-nt{font-size:8.5px;color:#66737d;margin:-4px 0 6px}</style>';
  /* بدون برنامه‌ی مبنا، ستون‌های «تاریخ مبنا» و «پایان طبق مبنا» نمی‌آیند */
  var colsOf = function (rep, tk) { var nb = rep && rep.snap && rep.snap.nb; return COLS[tk].filter(function (c) { return !(nb && ((tk === 'ms' && c[0] === 'b') || (tk === 'act' && c[0] === 'bf'))); }); };
  function prTable(rep, tk) {
    var cols = colsOf(rep, tk), rows = visRows(rep, tk); if (!rows.length) return '';
    var heads = cols.map(function (c) { return [esc(c[1]), isNumC(c) ? 'n' : '']; });
    var body = rows.map(function (o) {
      var r = o.row, lv = r.lv || 0;
      return '<tr' + (r.b ? ' class="cpr-b"' : '') + '>' + cols.map(function (c, ci) {
        var t = isComp(tk, r, c) ? 'v' : c[2], v = eff(rep, tk, r, c[0], o.usr), st = ci === 1 && tk === 'act' && lv > 2 ? ' style="padding-inline-start:' + ((lv - 2) * 10 + 6) + 'px"' : '';
        return '<td' + (isNumC(c) ? ' class="n"' : '') + st + '>' + show(t, v) + '</td>';
      }).join('') + '</tr>';
    });
    return (TCAP[tk] ? '<p class="cpr-cap">' + esc(TCAP[tk]) + '</p>' : '') + rTbl(heads, body) + (TNOTE[tk] ? '<p class="cpr-nt">' + esc(TNOTE[tk]) + '</p>' : '');
  }
  function prKpi(rep) {
    var rows = visRows(rep, 'kpi'); if (!rows.length) return '';
    return '<div class="kpis" style="grid-template-columns:repeat(' + Math.min(5, rows.length) + ',1fr)!important">' + rows.map(function (o) {
      var t = isComp('kpi', o.row, ['v', '', 'p']) ? 'v' : 'p';
      return '<div class="kpi"><label>' + esc(String(eff(rep, 'kpi', o.row, 'n', o.usr) || '')) + '</label><div class="n">' + (show(t, eff(rep, 'kpi', o.row, 'v', o.usr)) || '—') + '</div></div>';
    }).join('') + '</div>';
  }
  var paras = function (t) { t = String(t || '').trim(); return t ? '<div class="cpr-tx">' + esc(t) + '</div>' : ''; };
  function prSection(f, rep, k) {
    var s = SEC[k], h = paras(rep.x[k]);
    if (s[4] && s[4].pr) return h + safe(function () { return s[4].pr(f, rep); }, '');
    if (k === 'prg') return h + prKpi(rep) + prTable(rep, 'tm') + '<div class="cpr-ch">' + svgCurve(rep) + '</div>' + prTable(rep, 'ph') + '<div class="cpr-ch">' + svgBars(rep, 'ph') + '</div>' + prTable(rep, 'un');
    var t = '';
    (s[3] || []).forEach(function (tk) { t += prTable(rep, tk); });
    if (k === 'nxt' && t && rep.snap && rep.snap.nx) h += '<p class="cpr-cap">فعالیت‌هایی که تا ' + esc(fmtD(rep.snap.nx)) + ' برنامه دارند</p>';
    return h + t;
  }
  function printHtml(f, s) {
    var P = S.P, I = P.info || {}, x = f.f || {}, rep = repOf(f), sn = rep.snap, st = (s && s.st) || f.st || 'draft';
    var per = 'دوره‌ی ' + (x.d1 ? fmtIso(x.d1) : '—') + ' تا ' + (x.d2 ? fmtIso(x.d2) : '—');
    var h = PCSS + rHead('گزارش پیشرفت پروژه', (f.no ? 'شماره: <span style="direction:ltr;display:inline-block">' + esc(f.no) + '</span> — ' : '') + per);
    if (['draft', 'sub', 'ret'].indexOf(st) >= 0) h += '<div class="rdraft">پیش‌نویس — هنوز به تأیید نرسیده و برای ارسال نیست</div>';
    var meta = [['شماره', f.no ? '<span style="direction:ltr;display:inline-block">' + esc(f.no) + '</span>' : '—'], ['تاریخ گزارش', x.d2 ? fmtIso(x.d2, 'long') : '—'], ['دوره‌ی گزارش', (x.d1 ? fmtIso(x.d1) : '—') + ' تا ' + (x.d2 ? fmtIso(x.d2) : '—')], ['به', esc(x.to || I.employer || 'کارفرما')]];
    if (I.consultant) meta.push(['مشاور', esc(I.consultant)]);
    meta.push(['از', esc(I.contractor || 'پیمانکار')]);
    h += rKv(meta);
    if (!sn) return '<div class="cpr-p">' + h + '<p class="note">داده‌های گزارش هنوز ساخته نشده است.</p></div>';
    var n = 0;
    rep.ord.forEach(function (k) {
      if (!rep.on[k]) return; var body = prSection(f, rep, k); if (!String(body).trim()) return;
      n++; h += '<h2>' + dg(n) + '. ' + esc(title(rep, k)) + '</h2>' + body;
    });
    if (f.sent) h += '<p class="note">ارسال: ' + fmtD(iso2dn(f.sent.date), 'long') + ' — ' + esc(f.sent.how || '') + (f.sent.ref ? ' — شماره‌ی نامه ' + esc(f.sent.ref) : '') + '</p>';
    var T = FM_T[TP];
    h += '<div class="fm-sigs" style="grid-template-columns:repeat(' + T.sig.length + ',1fr)">' + T.sig.map(function (sg) { return '<div><span class="note">' + esc(sg[1]) + '</span><b>' + esc(safe(function () { return fmSgName(f, sg[0]); }, '') || '') + '</b><span class="note fm-sigl">تاریخ و امضا</span></div>'; }).join('') + '</div>';
    if (safe(function () { return fmSigned(f) && f.arc.no; }, false)) h += '<p class="note" style="margin-top:8px">شماره‌ی بایگانی: ' + esc(f.arc.no) + (f.arc.date ? ' — ' + fmtD(iso2dn(f.arc.date)) : '') + '</p>';
    h += '<div class="rfoot"><span>' + esc(I.name || '') + ' — گزارش پیشرفت ' + per + '</span><span>' + (f.no ? '<span style="direction:ltr;display:inline-block">' + esc(f.no) + '</span>' : 'پیش‌نویس') + '</span></div>';
    return '<div class="cpr-p">' + h + '</div>';
  }
  var _pr = window.fmPrintHtml;
  if (typeof _pr === 'function') window.fmPrintHtml = function (f, s) {
    if (isCpr(f)) { try { return printHtml(f, s); } catch (e) { try { errLog(e, 'cpr.pr'); } catch (x) { } } }
    return _pr.apply(this, arguments);
  };

  /* ---------- ویرایشگر ---------- */
  function edTable(rep, tk) {
    var cols = colsOf(rep, tk), sys = sysRows(rep, tk), usr = usrRows(rep, tk), nOv = 0;
    var cell = function (row, c, usr) {
      var v = eff(rep, tk, row, c[0], usr);
      if (isComp(tk, row, c)) return '<td class="num cpr-cmp">' + (show('v', v) || '—') + '</td>';
      var ov = !usr && hasOv(rep, tk, row.id, c[0]); if (ov) nOv++;
      var nv = num(v), disp = v == null || v === '' ? '' : c[2] === 'p' ? (nv == null ? String(v) : fmtN(nv * 100, 1)) : c[2] === 'n' ? (nv == null ? String(v) : fmtN(nv, Number.isInteger(nv) ? 0 : 2)) : String(v);
      var sv = row[c[0]], tip = ov ? 'مقدار سامانه: ' + (sv == null || sv === '' ? '—' : c[2] === 'p' ? fmtP(+sv, 1) : c[2] === 'n' ? fmtN(+sv, 2) : String(sv)) + ' — برای برگرداندن، خانه را خالی کنید' : '';
      var cls = 'cell' + (isNumC(c) ? ' numi' : '') + (c[0] === 'n' ? ' cpr-wn' : WIDE[c[0]] ? ' cpr-w' : DATEC[c[0]] ? ' cpr-dt' : '') + (ov ? ' cpr-ov' : '');
      return '<td><input class="' + cls + '" value="' + esc(disp) + '" data-ch="fm.cpr.c" data-tk="' + tk + '" data-id="' + esc(row.id) + '" data-c="' + c[0] + '" data-t="' + c[2] + '"' + (usr ? ' data-u="1"' : '')
        + ' data-fid="cpr|' + tk + '|' + esc(row.id) + '|' + c[0] + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + ' aria-label="' + esc(c[1]) + '"' + (isNumC(c) ? ' inputmode="decimal"' : '') + '></td>';
    };
    var line = function (row, usr) {
      var hid = !!rep.hide[tk + '|' + row.id];
      return '<tr class="' + (hid ? 'cpr-hid' : '') + (row.b ? ' cpr-b' : '') + '"><td><input type="checkbox" title="در گزارش بیاید" aria-label="در گزارش بیاید" ' + (hid ? '' : 'checked') + ' data-ch="fm.cpr.hd" data-tk="' + tk + '" data-id="' + esc(row.id) + '"></td>'
        + cols.map(function (c) { return cell(row, c, usr); }).join('')
        + '<td>' + (usr ? '<button class="ib" data-act="fm.cpr.rdel" data-tk="' + tk + '" data-id="' + esc(row.id) + '" aria-label="حذف ردیف">' + ic('trash', 13) + '</button>' : '') + '</td></tr>';
    };
    var body = sys.map(function (r) { return line(r, false); }).join('') + usr.map(function (r) { return line(r, true); }).join('');
    var h = (TCAP[tk] ? '<div class="xs mut mt8 mb4">' + esc(TCAP[tk]) + '</div>' : '')
      + '<div class="twrap free cpr-t"><table class="tbl dense"><thead><tr><th style="width:28px" title="در گزارش بیاید">✓</th>' + cols.map(function (c) { return '<th' + (isNumC(c) ? ' class="num"' : '') + '>' + esc(c[1]) + (c[2] === 'p' ? ' ٪' : '') + '</th>'; }).join('') + '<th style="width:30px"></th></tr></thead><tbody>'
      + (body || '<tr><td colspan="' + (cols.length + 2) + '" class="mut3 sm" style="padding:10px">ردیفی نیست</td></tr>') + '</tbody></table></div>';
    var btns = (tk !== 'kpi' ? '<button class="btn sm" data-act="fm.cpr.radd" data-tk="' + tk + '">' + ic('plus', 13) + ' ردیف دستی</button>' : '')
      + (nOv ? '<button class="btn sm" data-act="fm.cpr.reset" data-tk="' + tk + '">برگرداندن ' + dg(nOv) + ' خانه‌ی دستی به مقدار سامانه</button>' : '');
    return h + (TNOTE[tk] && (sys.length || usr.length) ? '<div class="xs mut3 mt4">' + esc(TNOTE[tk]) + '</div>' : '') + (btns ? '<div class="row gap4 mt4">' + btns + '</div>' : '');
  }
  function edSection(f, rep, k, i) {
    var s = SEC[k], on = !!rep.on[k], first = i === 0, last = i === rep.ord.length - 1;
    var ph = k === 'sum' ? 'خلاصه‌ی مدیریتی گزارش' : k === 'att' ? 'فهرست پیوست‌ها، هر کدام در یک سطر' : 'متن مقدمه یا توضیح این بخش (اختیاری)';
    var h = '<div class="sheet mb12 cpr-sec' + (on ? '' : ' off') + '"><div class="sh">'
      + '<input type="checkbox" ' + (on ? 'checked' : '') + ' data-ch="fm.cpr.on" data-s="' + k + '" title="این بخش در گزارش بیاید" aria-label="این بخش در گزارش بیاید">'
      + '<input class="cell cpr-ti" value="' + esc(title(rep, k)) + '" data-ch="fm.cpr.ti" data-s="' + k + '" data-fid="cpr|ti|' + k + '" aria-label="عنوان بخش">'
      + '<span style="flex:1"></span>' + (on ? '' : '<span class="xs mut">در گزارش نمی‌آید</span>')
      + '<button class="ib" data-act="fm.cpr.mv" data-s="' + k + '" data-d="-1" ' + (first ? 'disabled' : '') + ' aria-label="بخش بالاتر" title="بالاتر">↑</button><button class="ib" data-act="fm.cpr.mv" data-s="' + k + '" data-d="1" ' + (last ? 'disabled' : '') + ' aria-label="بخش پایین‌تر" title="پایین‌تر">↓</button></div>';
    if (!on) return h + '</div>';
    h += '<div class="sb"><textarea class="cpr-x" rows="' + (k === 'sum' ? 6 : k === 'att' ? 4 : 2) + '" data-ch="fm.cpr.x" data-s="' + k + '" data-fid="cpr|x|' + k + '" placeholder="' + ph + '" aria-label="' + esc(title(rep, k)) + '">' + esc(rep.x[k] || '') + '</textarea>';
    if (k === 'sum') h += '<div class="row gap4 mt4"><button class="btn sm" data-act="fm.cpr.auto">' + ic('wand', 13) + ' پیش‌نویس خودکار از اعداد</button></div>';
    if (s[4] && s[4].ed) h += safe(function () { return s[4].ed(f, rep); }, '');
    else if (k === 'prg') h += edTable(rep, 'kpi') + edTable(rep, 'tm') + '<div class="cpr-ch">' + svgCurve(rep) + '</div>' + edTable(rep, 'ph') + '<div class="cpr-ch">' + svgBars(rep, 'ph') + '</div>' + edTable(rep, 'un');
    else {
      if (k === 'nxt' && rep.snap && rep.snap.nx) h += '<div class="xs mut mt8">فعالیت‌هایی که تا ' + esc(fmtD(rep.snap.nx)) + ' برنامه دارند</div>';
      (s[3] || []).forEach(function (tk) { h += edTable(rep, tk); });
    }
    return h + '</div></div>';
  }
  function builder(E) {
    var f = E.f, rep = repOf(f), sn = rep.snap;
    if (E.ro) {
      var st = E.isNew ? { st: 'draft' } : safe(function () { return fmStatus(fmOf(E.key) || f); }, { st: f.st });
      return '<div class="sheet mb12"><div class="sh"><h3>متن گزارش</h3>' + (sn ? '<span class="xs mut">داده‌ها تا ' + esc(fmtIso(sn.d2)) + '</span>' : '') + '</div><div class="sb"><div class="rpt cpr-pv">' + printHtml(f, st) + '</div></div></div>';
    }
    var loading = !dataOk();
    var h = '<div class="sheet mb12" style="border-top-color:var(--brand)"><div class="sh"><h3>محتوای گزارش</h3>'
      + (sn ? '<span class="xs mut">اعداد و نمودارها از داده‌های ' + esc(fmtIso(sn.d2)) + ' — ساخته‌شده ' + esc(fmtD(ts2dn(sn.at))) + ' ساعت ' + esc(new Date(sn.at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })) + '</span>' : '')
      + '<span style="flex:1"></span><button class="btn sm" data-act="fm.cpr.refresh"' + (loading ? ' disabled' : '') + '>' + ic('wand', 13) + ' ' + (sn ? 'به‌روزرسانی از داده‌ها' : 'ساختن از داده‌ها') + '</button></div><div class="sb">'
      + (loading ? '<p class="hint" style="margin:0 0 6px">گزارش‌های روزانه در حال بارگذاری‌اند؛ بعد از آن «ساختن از داده‌ها» را بزنید.</p>' : '')
      + (sn && sn.d2 > sn.asOf ? '<div class="banner warn mb8">' + ic('warn', 16) + '<div>تاریخ گزارش (' + esc(fmtIso(sn.d2)) + ') بعد از تاریخ داده‌های برنامه (' + esc(fmtIso(sn.asOf)) + ') است؛ پیشرفت واقعی تا ' + esc(fmtIso(sn.asOf)) + ' حساب شده و پیشرفت برنامه‌ای تا تاریخ گزارش.</div></div>' : '')
      + '<p class="hint" style="margin:0">هر بخش را با تیک کنار عنوانش روشن یا خاموش کنید، عنوانش را عوض کنید و با ↑↓ جابه‌جا کنید. همه‌ی خانه‌های جدول‌ها قابل تغییرند؛ خانه‌ای که دستی عوض شده رنگی می‌شود (فقط اینجا، نه در چاپ) و خالی کردنش مقدار سامانه را برمی‌گرداند. تیک کنار هر ردیف یعنی آن ردیف در گزارش بیاید. «به‌روزرسانی از داده‌ها» اعداد سامانه را تازه می‌کند و متن‌ها، تغییرهای دستی و ردیف‌های پنهان را نگه می‌دارد. برای دیدن نسخه‌ی نهایی «چاپ با سربرگ» را بزنید.</p></div></div>';
    if (!sn) return h;
    rep.ord.forEach(function (k, i) { h += edSection(f, rep, k, i); });
    return '<div class="cpr">' + h + '</div>';
  }
  var _ed = window.fmEditor;
  if (typeof _ed === 'function') window.fmEditor = function () {
    var h = _ed.apply(this, arguments);
    try {
      var E = S.fmE; if (!E || !isCpr(E.f)) return h;
      var b = builder(E), at = h.indexOf('<h3>امضاکنندگان</h3>'), s = at >= 0 ? h.lastIndexOf('<div class="sheet mb12">', at) : -1;
      if (s < 0) s = h.lastIndexOf('<div class="dr-bar">');
      return s < 0 ? h + b : h.slice(0, s) + b + h.slice(s);
    } catch (e) { try { errLog(e, 'cpr.ed'); } catch (x) { } return h; }
  };

  /* ---------- خلاصه‌ی خودکار ---------- */
  function autoSum(rep) {
    var sn = rep.snap; if (!sn) return '';
    var K = {}; sysRows(rep, 'kpi').forEach(function (r) { K[r.id] = num(eff(rep, 'kpi', r, 'v')); });
    var L = [];
    if (K.act != null && K.plan != null) {
      var v = K.act - K.plan;
      L.push('پیشرفت فیزیکی پروژه تا تاریخ ' + fmtIso(sn.d2) + ' به ' + fmtP(K.act, 1) + ' رسیده است؛ پیشرفت برنامه‌ای در همین تاریخ ' + fmtP(K.plan, 1) + ' است' + (Math.abs(v) < 0.0005 ? ' و کار مطابق برنامه پیش می‌رود.' : ' و پروژه ' + fmtP(Math.abs(v), 1) + (v > 0 ? ' جلوتر از برنامه است.' : ' عقب‌تر از برنامه است.')));
    }
    if (K.pact != null) L.push('در این دوره (' + fmtIso(sn.d1) + ' تا ' + fmtIso(sn.d2) + ') پیشرفت واقعی ' + fmtP(K.pact, 1) + (K.pplan != null ? ' در برابر ' + fmtP(K.pplan, 1) + ' پیشرفت برنامه‌ای' : '') + ' بوده است.');
    var pr = visRows(rep, 'per'), done = pr.filter(function (o) { return o.row.k === 'done'; }).length, run = pr.filter(function (o) { return o.row.k === 'run'; }).length;
    if (done || run) L.push((done ? dg(done) + ' فعالیت در این دوره تکمیل شد' : '') + (done && run ? ' و ' : '') + (run ? dg(run) + ' فعالیت در جریان است' : '') + '.');
    var msd = visRows(rep, 'ms').filter(function (o) { return o.row.fi && o.row.fi >= sn.d1 && o.row.fi <= sn.d2; });
    if (msd.length) L.push('نقاط عطف محقق‌شده در این دوره: ' + msd.map(function (o) { return o.row.n; }).join('، ') + '.');
    var tr = visRows(rep, 'trn'); if (tr.length) L.push(dg(tr.length) + ' ترانسمیتال با ' + dg(tr.reduce(function (a, o) { return a + (+o.row.n || 0); }, 0)) + ' مدرک در این دوره ارسال شد.');
    var is = visRows(rep, 'iss'); if (is.length && rep.on.iss) L.push(dg(is.length) + ' مورد در بخش «' + title(rep, 'iss') + '» نیازمند اقدام یا پاسخ است.');
    return L.join('\n');
  }

  /* ---------- ساخت و تازه‌سازی ---------- */
  function refresh(f, quiet) {
    var rep = repOf(f), sn = null;
    try { sn = build(f); } catch (e) { try { errLog(e, 'cpr.build'); } catch (x) { } }
    if (!sn) { if (!quiet) toast('برای ساختن گزارش، تاریخ شروع و پایان دوره را درست وارد کنید', 'bad'); return false; }
    rep.snap = sn;
    /* خلاصه‌ای که کاربر دست نزده همراه اعداد تازه می‌شود؛ متن ویرایش‌شده دست نمی‌خورد */
    var a = autoSum(rep), cur = String(rep.x.sum || '').trim();
    if (!cur || (rep.xa != null && cur === String(rep.xa).trim())) rep.x.sum = a;
    rep.xa = a;
    var size = new Blob([JSON.stringify(f)]).size;
    if (size > 230000) toast('حجم گزارش زیاد است (' + dg(Math.round(size / 1024)) + ' کیلوبایت)؛ سطح جدول فعالیت‌ها را کمتر کنید', 'bad');
    return true;
  }
  /* دوره‌ی پیش‌فرض: از روز بعد از پایان آخرین گزارش تا تاریخ داده‌های برنامه؛ اگر گزارشی نیست و تا
     ده روز اول ماه هستیم ماه قبل کامل، وگرنه از اول ماه جاری تا تاریخ داده‌ها */
  function defaults(f) {
    var P = S.P, x = f.f = f.f || {}, prev = null, asIso = dn2iso(S.asOf);
    safe(function () { S.fm.forms.forEach(function (fx) { if (fx.pid === P.id && fx.tp === TP && !fx.cx && fx.st !== 'draft' && (fx.f || {}).d2 && (!prev || fx.f.d2 > prev)) prev = fx.f.d2; }); });
    x.to = x.to || (P.info || {}).employer || '';
    if (!x.d1 || !x.d2) {
      if (prev && prev < asIso) { x.d1 = dn2iso(iso2dn(prev) + 1); x.d2 = asIso; }
      else safe(function () {
        var k = monthKey(S.asOf), ms = monthStartDn(k);
        if (S.asOf - ms < 10) { x.d1 = dn2iso(monthStartDn(k - 1)); x.d2 = dn2iso(ms - 1); } else { x.d1 = dn2iso(ms); x.d2 = asIso; }
      });
      if (!x.d1 || !x.d2) { x.d1 = dn2iso(S.asOf - 29); x.d2 = asIso; }
    }
    x.lv = x.lv || LV_OPTS[1];
  }

  var _new = ACT['fm.new'];
  if (typeof _new === 'function') ACT['fm.new'] = function (el) {
    var r = _new.apply(this, arguments);
    try {
      var E = S.fmE;
      if (E && E.isNew && isCpr(E.f) && !E.f.rep) { defaults(E.f); repOf(E.f); if (dataOk()) refresh(E.f, true); E.dirty = true; render(); }
    } catch (e) { try { errLog(e, 'cpr.new'); } catch (x) { } }
    return r;
  };
  var _ff = CHG['fm.f'];
  if (typeof _ff === 'function') CHG['fm.f'] = function (el) {
    var r = _ff.apply(this, arguments);
    try {
      var E = S.fmE;
      if (E && !E.ro && isCpr(E.f) && ['d1', 'd2', 'lv'].indexOf(el.dataset.f) >= 0 && dataOk()) {
        var x = E.f.f || {};
        if (x.d1 && x.d2 && x.d1 > x.d2) { toast('تاریخ شروع دوره بعد از تاریخ گزارش است', 'bad'); render(); return r; }
        if (x.d1 && x.d2 && refresh(E.f, true)) { E.dirty = true; render(); toast('داده‌های گزارش برای دوره‌ی تازه ساخته شد', 'ok'); }
      }
    } catch (e) { try { errLog(e, 'cpr.f'); } catch (x) { } }
    return r;
  };
  var _val = window.fmValidate;
  if (typeof _val === 'function') window.fmValidate = function (f) {
    var m = _val.apply(this, arguments);
    if (isCpr(f) && !m) {
      var x = f.f || {};
      if (x.d1 && x.d2 && x.d1 > x.d2) return 'تاریخ شروع دوره بعد از تاریخ گزارش است';
      if (!(f.rep && f.rep.snap)) return 'موارد ناقص: داده‌های گزارش (دکمه‌ی «ساختن از داده‌ها»)';
      if (f.rep.snap.d1 !== x.d1 || f.rep.snap.d2 !== x.d2) return 'دوره‌ی گزارش عوض شده؛ «به‌روزرسانی از داده‌ها» را بزنید';
    }
    return m;
  };
  var _subj = window.fmSubj;
  if (typeof _subj === 'function') window.fmSubj = function (f) {
    if (isCpr(f)) { var x = f.f || {}; return 'دوره‌ی ' + (x.d1 ? fmtIso(x.d1) : '—') + ' تا ' + (x.d2 ? fmtIso(x.d2) : '—'); }
    return _subj.apply(this, arguments);
  };
  var _save = window.fmSave;
  if (typeof _save === 'function') window.fmSave = async function (submit) {
    var E = S.fmE;
    if (E && !E.ro && isCpr(E.f)) { var size = new Blob([JSON.stringify(E.f)]).size; if (size > 245000) return toast('حجم گزارش (' + dg(Math.round(size / 1024)) + ' کیلوبایت) از سقف ذخیره بیشتر است؛ سطح جدول فعالیت‌ها را کمتر کنید یا ردیف‌های دستی را کوتاه‌تر', 'bad'); }
    return _save.apply(this, arguments);
  };
  /* نامه‌ی همراه: عنوان و متن مناسب گزارش */
  var _trl = ACT['ltx.trl'];
  if (typeof _trl === 'function') ACT['ltx.trl'] = function (el) {
    var f = safe(function () { return fmOf(el.dataset.key); }, null), r = _trl.apply(this, arguments);
    try {
      var l = S.ui.ltr && S.ui.ltr.ed;
      if (isCpr(f) && l) {
        var x = f.f || {}, per = 'دوره‌ی ' + (x.d1 ? fmtIso(x.d1) : '—') + ' تا ' + (x.d2 ? fmtIso(x.d2) : '—');
        l.subj = 'ارسال گزارش پیشرفت پروژه — ' + per;
        var nm = String((S.P.info || {}).name || '').trim();
        l.body = 'به پیوست گزارش پیشرفت ' + (!nm ? 'پروژه' : /^پروژه/.test(nm) ? nm : 'پروژه‌ی ' + nm) + ' برای ' + per + ' به شماره‌ی ' + (f.no || '') + ' جهت استحضار ارسال می‌گردد.';
        render();
      }
    } catch (e) { try { errLog(e, 'cpr.trl'); } catch (x) { } }
    return r;
  };

  /* ---------- اقدام‌ها ---------- */
  var ed = function (fn, rr) { fmEd(function (f) { if (isCpr(f)) fn(repOf(f), f); }, rr); };
  ACT['fm.cpr.refresh'] = function () {
    var E = S.fmE; if (!E || E.ro || !isCpr(E.f)) return;
    if (!dataOk()) return toast('گزارش‌های روزانه هنوز بارگذاری نشده‌اند', 'bad');
    if (refresh(E.f)) { E.dirty = true; render(); toast('اعداد و نمودارها از داده‌های امروز ساخته شد؛ متن‌ها و تغییرهای دستی سر جایشان‌اند', 'ok'); }
  };
  ACT['fm.cpr.auto'] = async function () {
    var E = S.fmE; if (!E || E.ro || !isCpr(E.f)) return; var rep = repOf(E.f);
    if (String(rep.x.sum || '').trim() && !(await confirmDlg('متن فعلی خلاصه با پیش‌نویس خودکار جایگزین شود؟', { ok: 'جایگزین کن' }))) return;
    ed(function (rp) { rp.x.sum = rp.xa = autoSum(rp); }, true);
  };
  CHG['fm.cpr.on'] = function (el) { ed(function (rp) { rp.on[el.dataset.s] = !!el.checked; }, true); };
  CHG['fm.cpr.ti'] = function (el) { ed(function (rp) { var v = el.value.trim(); if (!v || v === SEC[el.dataset.s][1]) delete rp.t[el.dataset.s]; else rp.t[el.dataset.s] = v; }); };
  CHG['fm.cpr.x'] = function (el) { ed(function (rp) { rp.x[el.dataset.s] = el.value; }); };
  ACT['fm.cpr.mv'] = function (el) {
    ed(function (rp) { var k = el.dataset.s, i = rp.ord.indexOf(k), j = i + (+el.dataset.d); if (i < 0 || j < 0 || j >= rp.ord.length) return; rp.ord.splice(i, 1); rp.ord.splice(j, 0, k); }, true);
  };
  CHG['fm.cpr.hd'] = function (el) { ed(function (rp) { var k = el.dataset.tk + '|' + el.dataset.id; if (el.checked) delete rp.hide[k]; else rp.hide[k] = 1; }, true); };
  CHG['fm.cpr.c'] = function (el) {
    var t = el.dataset.t, raw = String(el.value).trim(), v;
    if (t === 'p' || t === 'n') {
      if (raw === '') v = '';
      else { var n = parseNum(raw); if (isNaN(n)) { toast('عدد نامعتبر', 'bad'); return render(); } v = t === 'p' ? Math.round(n * 1000) / 100000 : n; }
    } else v = el.value;
    ed(function (rp) {
      var tk = el.dataset.tk, id = el.dataset.id, c = el.dataset.c;
      if (el.dataset.u) { var row = usrRows(rp, tk).find(function (r) { return r.id === id; }); if (row) row[c] = v; return; }
      var sys = sysRows(rp, tk).find(function (r) { return r.id === id; }), k = okey(tk, id, c), sv = sys ? sys[c] : null;
      var same = t === 'p' || t === 'n' ? (v !== '' && num(sv) != null && Math.abs(num(sv) - v) < (t === 'p' ? 0.00051 : 1e-9)) : String(sv == null ? '' : sv) === String(v);
      if (v === '' || same) delete rp.ov[k]; else rp.ov[k] = v;
    }, true);
  };
  ACT['fm.cpr.radd'] = function (el) {
    ed(function (rp) { var tk = el.dataset.tk, row = { id: 'u' + uid() }; COLS[tk].forEach(function (c) { if (c[2] !== 'v') row[c[0]] = ''; }); (rp.add[tk] = rp.add[tk] || []).push(row); }, true);
  };
  ACT['fm.cpr.rdel'] = function (el) {
    ed(function (rp) { var tk = el.dataset.tk; rp.add[tk] = (rp.add[tk] || []).filter(function (r) { return r.id !== el.dataset.id; }); delete rp.hide[tk + '|' + el.dataset.id]; }, true);
  };
  ACT['fm.cpr.reset'] = async function (el) {
    var tk = el.dataset.tk;
    if (!(await confirmDlg('خانه‌های دستی این جدول به مقدار سامانه برگردند؟', { ok: 'برگرداندن' }))) return;
    ed(function (rp) { Object.keys(rp.ov).forEach(function (k) { if (k.indexOf(tk + '|') === 0) delete rp.ov[k]; }); }, true);
  };

  /* ---------- منو: «برنامه‌ریزی و کنترل پروژه ← گزارش پیشرفت به کارفرما» ---------- */
  try {
    var pc = TL_M.find(function (m) { return m.id === 'pc'; });
    if (pc && !pc.items.some(function (it) { return it.k === 'frm:cpr'; })) {
      var gi = pc.items.findIndex(function (it) { return it.k === 'sch'; });
      pc.items.splice(gi >= 0 ? gi + 1 : 0, 0, { l: 'گزارش پیشرفت به کارفرما', s: 'گزارش کارفرما', i: 'rpt', v: 'frm', g: [TP], k: 'frm:cpr', _m: 'pc' });
    }
  } catch (e) { try { errLog(e, 'cpr.menu'); } catch (x) { } }

  /* برای بخش‌هایی که ماژول‌های دیگر اضافه می‌کنند (مثل تصاویر پیشرفت) */
  function addSec(def, after) {
    if (!def || SEC[def[0]]) return;
    var i = SECS.findIndex(function (s) { return s[0] === after; });
    SECS.splice(i >= 0 ? i + 1 : SECS.length, 0, def); SEC[def[0]] = def;
  }
  window.CPR = { TP: TP, build: build, repOf: repOf, printHtml: printHtml, autoSum: autoSum, refresh: refresh, addSec: addSec, SECS: SECS, COLS: COLS, eff: eff, visRows: visRows, title: title, isCpr: isCpr, dataOk: dataOk };

  var css = document.createElement('style');
  css.textContent =
    '.cpr-sec>.sh{gap:6px;align-items:center}.cpr-sec .cpr-ti{font-weight:600;font-size:14px;max-width:440px}.cpr-sec.off .cpr-ti{color:var(--ink3)}.cpr-sec.off{opacity:.8}' +
    '.cpr-x{width:100%;height:auto;padding:6px 9px;font:inherit;line-height:1.8;resize:vertical}' +
    '.cpr-t td{vertical-align:middle}.cpr-t input.cell{min-width:64px}.cpr-t input.cpr-w{min-width:180px}.cpr-t input.cpr-wn{min-width:320px}.cpr-t input.cpr-dt{min-width:104px}' +
    '.cpr-ov{background:color-mix(in srgb,var(--warn) 24%,transparent)!important}' +
    '.cpr-hid td:not(:first-child){opacity:.4}.cpr-t tr.cpr-b td input.cell{font-weight:600}.cpr-cmp{color:var(--ink2);white-space:nowrap}' +
    '.cpr-ch{max-width:720px;margin:8px auto}.cpr-leg{font-size:11px;text-align:center;color:var(--ink3);margin:2px 0 8px}.cpr-leg span{margin:0 8px}' +
    '.cpr-pv{max-width:900px;margin:auto}';
  document.head.appendChild(css);
})();

