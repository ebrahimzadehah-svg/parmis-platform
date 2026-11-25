
/* ====================================================================
   دفتر مغایرت‌های گزارش روزانه — دفتر کار کنترل پروژه
   --------------------------------------------------------------------
   هر جا کارفرما گزارش روزانه را با اصلاح امضا کرده و ما نپذیرفته‌ایم
   (یا هنوز تصمیم نگرفته‌ایم)، یک مغایرت باز است. این مغایرت‌ها مدرک‌اند:
   پشتوانه‌ی رویداد تأخیر و مطالبه‌ی ضرر و زیان. اگر پیگیری نشوند،
   یا فراموش می‌شوند یا در پایان پروژه بی‌پشتوانه می‌مانند.

   چرخه‌ی هر مورد:
     منتظر تصمیم ما → در اختلاف → در پیگیری با کارفرما →
       حل‌شده با توافق  |  ارجاع به لایحه  |  بسته‌شده بدون ادعا
   با مسئول، تاریخ اقدام بعدی و دفترچه‌ی اقدام‌ها.

   «حل‌شده با توافق» عدد توافق را روی تصمیم همان گزارش می‌نشاند
   (تصمیم = «توافق روی مقدار دیگر»)، پس پیشرفت از همان روزِ گزارش با عدد
   توافق حساب می‌شود. وضعیت‌های دیگر عدد را عوض نمی‌کنند: پیشرفت از عدد
   ما می‌ماند. «بسته‌شده بدون ادعا» یعنی دنبالش نمی‌رویم، نه اینکه عدد
   کارفرما را پذیرفته‌ایم؛ اگر پذیرفته‌ایم، «حل‌شده با توافق» است.

   هر مورد به یک رویداد تأخیر (یا رویداد تازه‌ای که از همین مورد ساخته
   می‌شود) و/یا یک سرفصل ضرر و زیان وصل می‌شود، و در لایحه زیر همان
   رویداد و سرفصل به‌عنوان پشتوانه دیده می‌شود.

   داده‌ها همان رکوردهای گواهی کارفرما روی گزارش‌اند (parmis-dr-cl.js) و
   از لایه‌ی parmis-dr-store.js ذخیره می‌شوند. نسخه‌ی چاپی دفتر در
   «گزارش‌ها» می‌ماند.
   ==================================================================== */
(function () {
  'use strict';
  if (!window.DRX || !window.DRCL) return;
  var X = window.DRX, C = window.DRCL;
  var FU = C.FU, SEC = C.SEC, stN = C.stN;
  var RANK = { dec: 0, open: 1, fu: 2, clm: 3, agr: 4, acc: 5, drop: 6 };
  var LIVE = { dec: 1, open: 1, fu: 1 };                 /* نیازمند اقدام */
  var FLT = [['nd', 'همه به‌جز بسته‌شده'], ['dec', 'منتظر تصمیم ما'], ['open', 'در اختلاف'], ['fu', 'در پیگیری با کارفرما'], ['clm', 'ارجاع به لایحه'], ['res', 'حل‌شده'], ['drop', 'بسته‌شده بدون ادعا'], ['all', 'همه']];
  var inF = function (f, s) { return f === 'all' ? true : f === 'nd' ? s !== 'drop' : f === 'res' ? (s === 'agr' || s === 'acc') : f === s; };
  var CHIP = { dec: 'warn', open: 'late', fu: 'warn', clm: 'prog', agr: 'done', acc: 'done', drop: '' };

  function ui() { S.ui.dx = S.ui.dx || { f: 'nd', q: '', open: '' }; return S.ui.dx; }
  var today = function () { return todayDn(); };
  var plain = function (sec, v, unit) {
    if (sec === 'dk') return C.stgName(v);
    if (sec === 'txt') return String(v || '—');
    if (v === '' || v == null) return '—';
    return fmtN(C.num(v), 2) + (unit ? ' ' + unit : '');
  };
  var cut = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  /* ---------- همه‌ی موارد پروژه ---------- */
  function items(P) {
    var out = [];
    X.list(P).forEach(function (o) {
      o.v.ch.forEach(function (c) { out.push({ r: o.r, c: c, key: X.key(o.r), s: C.fuSt(c) }); });
    });
    return out.sort(function (a, b) { return (RANK[a.s] - RANK[b.s]) || (a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : 0) || ((a.c.c0 || 0) - (b.c.c0 || 0)); });
  }
  function find(key, id) {
    var r = S.dr.reps.get(key); if (!r) return null;
    var c = X.view(r).ch.find(function (x) { return x.id === id; }); if (!c) return null;
    return { r: r, c: c, key: key, s: C.fuSt(c) };
  }
  var overdue = function (o) { var n = o.c.fu && o.c.fu.next; return !!n && (LIVE[o.s] || o.s === 'clm') && iso2dn(n) < today(); };
  var lastAct = function (c) { var L = ((c.fu && c.fu.log) || []); for (var i = L.length - 1; i >= 0; i--) if (L[i].k === 'act') return L[i]; return null; };
  var lastAny = function (c) { var L = ((c.fu && c.fu.log) || []); return L.length ? L[L.length - 1] : null; };
  function dlOf(P, id) { return id ? (P.delays || []).find(function (d) { return d.id === id; }) : null; }
  function hdOf(P, id) { try { return id ? (clmOf(P).heads || []).find(function (h) { return h.id === id; }) : null; } catch (e) { return null; } }
  function hit(o, q) {
    if (!q) return true;
    var c = o.c, f = c.fu || {}, s = [c.lab, c.why, c.note, f.own, (f.log || []).map(function (l) { return l.note; }).join(' '), fmtIso(o.r.date), SEC[c.sec]];
    try { s.push(drNo(o.r), drUnitShort(o.r.u)); } catch (e) { }
    return s.join(' ').toLowerCase().indexOf(q.toLowerCase()) >= 0;
  }
  function counts(all) {
    var n = { all: all.length, dec: 0, open: 0, fu: 0, clm: 0, agr: 0, acc: 0, drop: 0, late: 0 };
    all.forEach(function (o) { n[o.s]++; if (overdue(o)) n.late++; });
    n.nd = n.all - n.drop; n.res = n.agr + n.acc; n.live = n.dec + n.open + n.fu;
    return n;
  }
  function owners() {
    var m = {};
    try { Object.keys((S.acl && S.acl.people) || {}).forEach(function (id) { var n = drName(id); if (n && !/^کاربر /.test(n)) m[n] = 1; }); } catch (e) { }
    try { drPeople().forEach(function (p) { if (p.act !== false && (p.n || '').trim()) m[p.n.trim()] = 1; }); } catch (e) { }
    return Object.keys(m).sort(function (a, b) { return a.localeCompare(b, 'fa'); }).slice(0, 400);
  }

  /* ---------- ردیف دفتر ---------- */
  /* در حالت فقط خواندنی دکمه‌های .dlb پنهان می‌شوند؛ کد رویداد آنجا متن ساده است */
  var dlBtn = function (P, d, label) { var ro = false; try { ro = isRO(); } catch (e) { } return ro ? '<span class="xs">' + label + '</span>' : '<button class="dlb" data-act="dl.open" data-id="' + esc(d.id) + '" title="' + esc(dlTitle(d)) + '">' + label + '</button>'; };
  function linkCell(P, o, ed, A) {
    var f = o.c.fu || {}, dl = dlOf(P, f.dl), hd = hdOf(P, f.qn), h = '';
    if (dl) h += dlBtn(P, dl, esc(dlCode(P, dl)) + ' ' + esc(cut(dlTitle(dl), 28)));
    else if (f.dl) h += '<span class="chip late"><i></i>رویداد حذف شده</span>';
    if (hd) h += '<div class="xs mt4">' + ic('money', 12) + ' ' + esc(cut(hd.title || '', 34)) + '</div>';
    else if (f.qn) h += '<div class="xs bad mt4">سرفصل حذف شده</div>';
    if (ed) h += '<div class="mt4"><button class="btn sm" data-act="dr.dx.link" ' + A + '>' + (f.dl || f.qn ? 'ویرایش اتصال' : 'اتصال به لایحه') + '</button></div>';
    return h || '<span class="xs mut">—</span>';
  }
  function agreedCtl(o, ed, A) {
    var c = o.c, dis = ed ? '' : ' disabled';
    if (c.sec === 'dk') return '<select class="cell mt4" data-ch="dr.dx.agreed" ' + A + dis + '><option value=""' + (!c.agreed ? ' selected' : '') + '>(حذف شده)</option>' + S.P.dr.est.map(function (s) { return '<option value="' + s.k + '"' + (c.agreed === s.k ? ' selected' : '') + '>' + esc(s.n) + '</option>'; }).join('') + '</select>';
    if (c.sec === 'txt') return '<textarea class="cell mt4" rows="2" placeholder="متن توافق‌شده" data-ch="dr.dx.agreed" ' + A + dis + '>' + esc(c.agreed || '') + '</textarea>';
    return '<input class="cell numi mt4" style="width:96px" placeholder="مقدار توافق" value="' + esc(c.agreed === '' || c.agreed == null ? '' : fmtN(C.num(c.agreed), 2)) + '" data-ch="dr.dx.agreed" ' + A + dis + '>';
  }
  /* دفتر برای کاربر «فقط خواندنی» پروژه فقط نمایش است (مثل بقیه‌ی صفحه‌های لایحه)؛ نویسنده‌ی گزارش از خود گزارش ثبت می‌کند */
  var canReg = function (r) { try { return !isRO() && X.canEdit(r); } catch (e) { return false; } };
  function row(P, o, U) {
    var r = o.r, c = o.c, f = c.fu || {}, ed = canReg(r), dis = ed ? '' : ' disabled';
    var A = 'data-key="' + esc(o.key) + '" data-id="' + esc(c.id) + '"', id = o.key + '|' + c.id, open = U.open === id, od = overdue(o);
    var la = lastAct(c), lz = la || lastAny(c), no = ''; try { no = drNo(r); } catch (e) { }
    var unit = ''; try { unit = drUnitShort(r.u); } catch (e) { unit = r.u || ''; }
    var stSel = ed
      ? '<select class="cell" data-ch="dr.dx.st" ' + A + '>' + FU.map(function (x) { return '<option value="' + x[0] + '"' + (o.s === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>'
      : '<span class="chip ' + CHIP[o.s] + '"><i></i>' + esc(stN(FU, o.s)) + '</span>';
    var h = '<tr class="dx-r dx-' + o.s + (open ? ' on' : '') + '" id="dx-' + esc(c.id) + '">'
      + '<td class="nw"><b>' + esc(fmtIso(r.date)) + '</b><div class="xs"><button class="lnk" data-act="dr.dx.open" data-key="' + esc(o.key) + '" title="باز کردن گزارش">' + esc(no) + '</button></div><div class="xs mut">' + esc(unit) + '</div></td>'
      + '<td><span class="xs mut">' + esc(SEC[c.sec] || c.sec) + '</span><div>' + esc(c.lab) + '</div>' + (c.why ? '<div class="xs mut mt4">دلیل کارفرما: ' + esc(cut(c.why, 90)) + '</div>' : '') + '</td>'
      + '<td class="' + (c.sec === 'txt' ? '' : 'nw') + '" style="' + (c.sec === 'txt' ? 'min-width:180px' : '') + '"><div><span class="xs mut">ما:</span> <b>' + C.fmtVal(c.sec, c.sec === 'txt' ? cut(c.ours, 60) : c.ours, c.unit) + '</b></div><div><span class="xs mut">کارفرما:</span> ' + C.fmtVal(c.sec, c.sec === 'txt' ? cut(c.theirs, 60) : c.theirs, c.unit) + '</div></td>'
      + '<td style="min-width:170px">' + stSel + (o.s === 'agr' ? agreedCtl(o, ed, A) : '') + '</td>'
      + '<td style="min-width:130px"><input class="cell" list="dxOwn" value="' + esc(f.own || '') + '" placeholder="—" data-ch="dr.dx.own" ' + A + dis + '></td>'
      + '<td style="min-width:120px">' + dpInput(f.next || '', 'data-ch="dr.dx.next" ' + A + dis) + (od ? '<div class="xs bad mt4">' + dg(today() - iso2dn(f.next)) + ' روز گذشته</div>' : '') + '</td>'
      + '<td style="min-width:170px">' + (lz ? '<div class="' + (la ? '' : 'mut') + '">' + esc(cut(lz.note, 80)) + '</div><div class="xs mut">' + esc(fmtIso(lz.date)) + ' — ' + esc(drName(lz.w)) + '</div>' : '<span class="xs mut">—</span>')
      + '<div class="mt4"><button class="btn sm" data-act="dr.dx.tog" ' + A + '>' + (open ? 'بستن' : ed ? '+ اقدام / تاریخچه' : 'تاریخچه') + ((f.log || []).length ? ' (' + dg(f.log.length) + ')' : '') + '</button></div></td>'
      + '<td style="min-width:150px">' + linkCell(P, o, ed, A) + '</td>'
      + '</tr>';
    if (open) h += detail(o, ed, A);
    return h;
  }
  function detail(o, ed, A) {
    var c = o.c, L = ((c.fu && c.fu.log) || []).slice().reverse(), me = S.db.uid;
    var log = L.length ? L.map(function (l) {
      return '<li class="' + (l.k === 'act' ? '' : 'mut') + '"><span class="xs mut nw">' + esc(fmtIso(l.date)) + ' — ' + esc(drName(l.w)) + '</span> ' + esc(l.note || '').replace(/\n/g, '<br>')
        + (ed && l.k === 'act' && (l.w === me || drAdmin()) ? ' <button class="ib" data-act="dr.dx.logdel" ' + A + ' data-l="' + esc(l.id) + '" aria-label="حذف">' + ic('trash', 13) + '</button>' : '') + '</li>';
    }).join('') : '<li class="mut xs">هنوز اقدامی ثبت نشده.</li>';
    return '<tr class="dx-x"><td colspan="8"><div class="dx-xb">'
      + '<div class="dx-full">' + (c.why ? '<div><b class="xs">دلیل کارفرما:</b> ' + esc(c.why) + '</div>' : '') + (c.note ? '<div><b class="xs">یادداشت ما روی گزارش:</b> ' + esc(c.note) + '</div>' : '')
      + (c.sec === 'txt' ? '<div class="mt4"><b class="xs">متن ما:</b> ' + esc(c.ours || '') + '</div><div><b class="xs">متن کارفرما:</b> ' + esc(c.theirs || '—') + '</div>' : '') + '</div>'
      + '<ul class="dx-log">' + log + '</ul>'
      + (ed ? '<div class="dx-new"><div class="row gap4" style="align-items:flex-start;flex-wrap:wrap">' + dpInput(dn2iso(today()), 'id="dxLd" style="max-width:120px" aria-label="تاریخ اقدام"')
        + '<textarea class="cell" id="dxLn" rows="2" style="flex:1;min-width:220px" placeholder="اقدام انجام‌شده — مثلاً نامه‌ی شماره‌ی … به کارفرما، جلسه با نظارت، پاسخ کارفرما"></textarea>'
        + '<button class="btn sm pri" data-act="dr.dx.log" ' + A + '>ثبت اقدام</button></div></div>' : '')
      + '</div></td></tr>';
  }

  /* ---------- زبانه‌ی دفتر در «لایحه‌ی تأخیرات» ---------- */
  function dxTab() {
    var P = S.P, U = ui();
    try { if (!S.dr.loaded && typeof drInit === 'function') drInit(); } catch (e) { }
    if (!drOn()) return '<div class="empty"><b>دفتر مغایرت‌ها به اتصال حساب نیاز دارد</b>گزارش‌های روزانه و گواهی کارفرما فقط با حساب متصل خوانده می‌شوند.</div>';
    if (!S.dr.loaded) return '<div class="empty"><b>گزارش‌های روزانه در حال بارگذاری‌اند…</b>چند لحظه صبر کنید.</div>';
    var all = items(P), n = counts(all), q = (U.q || '').trim();
    var list = all.filter(function (o) { return inF(U.f, o.s) && hit(o, q); });
    var kpi = function (l, v, s, cls) { return '<div class="kpi"><label>' + l + '</label><div class="n ' + (cls || '') + '">' + dg(v) + '</div><div class="s">' + (s || '') + '</div></div>'; };
    var h = '<div class="kpis mb12">'
      + kpi('مغایرت‌های ثبت‌شده', n.all, 'از ' + dg(X.list(P).length) + ' گزارش با گواهی کارفرما')
      + kpi('منتظر تصمیم ما', n.dec, 'هنوز نه پذیرفته، نه رد', n.dec ? 'warn' : '')
      + kpi('در اختلاف و پیگیری', n.open + n.fu, dg(n.open) + ' در اختلاف · ' + dg(n.fu) + ' در پیگیری', n.open + n.fu ? 'bad' : '')
      + kpi('ارجاع به لایحه', n.clm, 'وصل به رویداد یا سرفصل')
      + kpi('حل‌شده', n.res, dg(n.agr) + ' با توافق · ' + dg(n.acc) + ' پذیرفته', 'ok')
      + kpi('اقدام عقب‌افتاده', n.late, 'تاریخ اقدام بعدی گذشته', n.late ? 'bad' : '')
      + '</div>';
    h += '<div class="row gap4 mb8 dx-bar" style="flex-wrap:wrap;align-items:center">'
      + FLT.map(function (x) { var k = x[0], v = n[k] != null ? n[k] : 0; return '<button class="btn sm" aria-pressed="' + (U.f === k) + '" data-act="dr.dx.f" data-arg="' + k + '">' + x[1] + ' <span class="xs">' + dg(v) + '</span></button>'; }).join('')
      + '<span class="grow"></span><div style="width:220px"><input type="search" placeholder="جستجو در شرح، دلیل، مسئول…" value="' + esc(U.q || '') + '" data-in="dr.dx.q" data-fid="dxq" aria-label="جستجو در دفتر مغایرت‌ها"></div>'
      + '<button class="btn sm" data-act="dr.dx.print">' + ic('print', 14) + ' چاپ دفتر</button></div>';
    if (!all.length) {
      h += '<div class="empty"><b>مغایرتی ثبت نشده</b>وقتی کارفرما گزارش روزانه‌ای را با اصلاح امضا کرد، در همان گزارش (بخش «گواهی کارفرما») تغییرهایش را ثبت کنید. هر تغییری که نپذیرید یا هنوز درباره‌اش تصمیم نگرفته باشید، اینجا برای پیگیری می‌آید.</div>';
      return h + hint();
    }
    var body = '', g = null;
    list.forEach(function (o) {
      if (o.s !== g) { g = o.s; var k = list.filter(function (x) { return x.s === g; }).length; body += '<tr class="dx-g"><td colspan="8"><span class="chip ' + CHIP[g] + '"><i></i>' + esc(stN(FU, g)) + '</span> <span class="xs mut">' + dg(k) + ' مورد</span></td></tr>'; }
      body += row(P, o, U);
    });
    h += '<datalist id="dxOwn">' + owners().map(function (x) { return '<option value="' + esc(x) + '"></option>'; }).join('') + '</datalist>';
    h += '<div class="twrap free dx"><table class="tbl dense"><thead><tr><th style="min-width:104px">گزارش</th><th style="min-width:200px">شرح</th><th>ما / کارفرما</th><th>وضعیت</th><th>مسئول پیگیری</th><th>اقدام بعدی</th><th>آخرین اقدام</th><th>ارتباط با لایحه</th></tr></thead><tbody>'
      + (body || '<tr><td colspan="8" class="empty sm">با این فیلتر موردی نیست.</td></tr>') + '</tbody></table></div>';
    return h + hint();
  }
  function hint() {
    return '<p class="hint mt8">پیشرفت: تا وقتی موردی «حل‌شده با توافق» یا «پذیرفته» نشده، پیشرفت از عدد ما می‌آید. با «حل‌شده با توافق»، مقدار توافق (پیش‌فرض عدد کارفرما، قابل اصلاح) روی تصمیم همان گزارش ثبت می‌شود و پیشرفت از همان روزِ گزارش با آن عدد حساب می‌شود؛ اگر دوره‌ی آن روز بسته باشد، این تغییر تا باز شدن دوره ثبت نمی‌شود. «بسته‌شده بدون ادعا» عدد را عوض نمی‌کند. اتصال به رویداد تأخیر یا سرفصل ضرر و زیان، مورد را به «ارجاع به لایحه» می‌برد و در زبانه‌های «رویدادهای تأخیر» و «مطالبات مالی» زیر همان رویداد یا سرفصل به‌عنوان پشتوانه دیده می‌شود.</p>';
  }

  /* زبانه در لایحه، بعد از «مطالبات مالی»؛ تعداد موارد نیازمند اقدام کنار عنوان */
  try {
    if (!CLM_TABS.some(function (t) { return t[0] === 'dx'; })) {
      var tab = ['dx', ''];
      Object.defineProperty(tab, 1, { enumerable: true, get: function () {
        var k = 0; try { if (S.P && S.dr && S.dr.loaded) k = counts(items(S.P)).live; } catch (e) { }
        return 'مغایرت‌های گزارش روزانه' + (k ? ' <span class="chip warn" style="margin-inline-start:5px">' + dg(k) + '</span>' : '');
      } });
      var qi = CLM_TABS.findIndex(function (t) { return t[0] === 'qn'; });
      CLM_TABS.splice(qi >= 0 ? qi + 1 : CLM_TABS.length, 0, tab);
    }
  } catch (e) { try { errLog(e, 'dx.tab'); } catch (x) { } }
  var _brief = window.clmBriefTab;
  if (typeof _brief === 'function') window.clmBriefTab = function () { if (S.ui.clm && S.ui.clm.tab === 'dx') return dxTab(); return _brief.apply(this, arguments); };

  /* منو: «برنامه‌ریزی و کنترل پروژه ← تأخیرات، لایحه و دستور کار ← مغایرت‌های گزارش روزانه» */
  try {
    var pc = TL_M.find(function (m) { return m.id === 'pc'; });
    var grp = pc && pc.items.find(function (it) { return it.vs && it.vs.some(function (e) { return e.v === 'clm'; }); });
    var DXI = { l: 'دفتر مغایرت‌های گزارش روزانه', ls: 'مغایرت‌های گزارش روزانه', s: 'مغایرت‌ها', i: 'warn', v: 'clm', t: ['dx'], k: 'clm:dx', _m: 'pc' };
    if (grp && !grp.vs.some(function (e) { return e.k === 'clm:dx'; })) {
      var bi = grp.vs.findIndex(function (e) { return e.v === 'clm'; }), base = grp.vs[bi];
      grp.vs.splice(bi + 1, 0, DXI);
      /* «لایحه‌ی تأخیرات» همه‌ی زبانه‌ها به‌جز دفتر است، تا در نوار زیرمنو هر کدام جای خودش روشن شود */
      if (base && !base.t) Object.defineProperty(base, 't', { configurable: true, enumerable: true, get: function () { return CLM_TABS.map(function (x) { return x[0]; }).filter(function (k) { return k !== 'dx'; }); } });
    } else if (pc && !grp && !pc.items.some(function (e) { return e.k === 'clm:dx'; })) pc.items.push(DXI);
  } catch (e) { try { errLog(e, 'dx.menu'); } catch (x) { } }

  /* ---------- پشتوانه در لایحه ---------- */
  function backing(kind) {
    var P = S.P; if (!drOn() || !S.dr.loaded) return '';
    var all = items(P), linked = all.filter(function (o) { return o.c.fu && o.c.fu[kind]; });
    var loose = all.filter(function (o) { return LIVE[o.s] && !(o.c.fu && (o.c.fu.dl || o.c.fu.qn)); });
    if (!linked.length && !loose.length) return '';
    var by = {}, ord = [];
    linked.forEach(function (o) { var t = o.c.fu[kind]; if (!by[t]) { by[t] = []; ord.push(t); } by[t].push(o); });
    var name = function (t) {
      if (kind === 'dl') { var d = dlOf(P, t); return d ? dlBtn(P, d, esc(dlCode(P, d))) + ' ' + esc(dlTitle(d)) : '<span class="bad">رویداد حذف شده</span>'; }
      var hh = hdOf(P, t); return hh ? esc(hh.title || '') : '<span class="bad">سرفصل حذف شده</span>';
    };
    var rows = ord.map(function (t) {
      return '<tr><td style="min-width:200px">' + name(t) + '</td><td>' + by[t].map(function (o) {
        var c = o.c, no = ''; try { no = drNo(o.r); } catch (e) { }
        return '<div class="dx-bk"><span class="nw">' + esc(fmtIso(o.r.date)) + '</span> · <button class="lnk" data-act="dr.dx.open" data-key="' + esc(o.key) + '">' + esc(no) + '</button> · ' + esc(SEC[c.sec] || '') + ' «' + esc(cut(c.lab, 60)) + '»: ما ' + C.fmtVal(c.sec, c.sec === 'txt' ? cut(c.ours, 40) : c.ours, c.unit) + '، کارفرما ' + C.fmtVal(c.sec, c.sec === 'txt' ? cut(c.theirs, 40) : c.theirs, c.unit)
          + ' <span class="chip ' + CHIP[o.s] + '"><i></i>' + esc(stN(FU, o.s)) + '</span> <button class="lnk xs" data-act="dr.dx.go" data-key="' + esc(o.key) + '" data-id="' + esc(c.id) + '">پیگیری</button></div>';
      }).join('') + '</td></tr>';
    }).join('');
    return '<div class="sheet mb12" style="margin-top:12px"><div class="sh"><h3>پشتوانه از گزارش‌های روزانه</h3><span class="xs mut">مغایرت‌های گزارش روزانه با کارفرما که به ' + (kind === 'dl' ? 'این رویدادها' : 'این سرفصل‌ها') + ' وصل شده‌اند</span></div><div class="sb p0">'
      + (rows ? '<table class="tbl dense"><thead><tr><th>' + (kind === 'dl' ? 'رویداد' : 'سرفصل') + '</th><th>مغایرت‌های پشتوانه</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="xs mut" style="padding:10px 14px">هنوز مغایرتی به ' + (kind === 'dl' ? 'رویدادی' : 'سرفصلی') + ' وصل نشده.</p>')
      + '</div></div>'
      + (loose.length ? '<div class="banner warn"><div><b>' + dg(loose.length) + ' مغایرت باز گزارش روزانه هنوز به لایحه وصل نشده یا تعیین تکلیف نشده است.</b><div class="xs mut mt4">اگر پشتوانه‌ی رویداد تأخیر یا مطالبه‌اند، وصلشان کنید؛ اگر نه، «بسته‌شده بدون ادعا» بزنید تا در پایان پروژه مدرکی بی‌تکلیف نماند.</div></div><button class="btn sm" data-act="clm.tab" data-arg="dx" style="flex:none">دفتر مغایرت‌ها</button></div>' : '');
  }
  var _ev = window.clmEvTab;
  if (typeof _ev === 'function') window.clmEvTab = function () { var h = _ev.apply(this, arguments); try { return h + backing('dl'); } catch (e) { try { errLog(e, 'dx.ev'); } catch (x) { } return h; } };
  var _qn = window.clmQnTab;
  if (typeof _qn === 'function') window.clmQnTab = function () { var h = _qn.apply(this, arguments); try { return h + backing('qn'); } catch (e) { try { errLog(e, 'dx.qn'); } catch (x) { } return h; } };

  /* ---------- اقدام‌ها ---------- */
  function edit(el) {
    var o = find(el.dataset.key, el.dataset.id);
    if (!o) { toast('این مورد پیدا نشد؛ شاید حذف شده باشد', 'bad'); render(); return null; }
    if (!canReg(o.r)) { toast('اجازه‌ی ثبت پیگیری روی این گزارش را ندارید', 'bad'); render(); return null; }
    return o;
  }
  var logE = function (k, note, date) { return { id: 'l' + uid(), at: Date.now(), w: S.db.uid, date: date || dn2iso(today()), note: note, k: k }; };
  function save(o, c1) {
    if (C.locked(o.r) && C.moves(o.c, c1)) { toast(C.lockTxt(), 'bad'); render(); return Promise.resolve(null); }
    return X.put(o.r, 'ch', c1).catch(function (e) { X.err(e); render(); });
  }
  var fuOf = function (c) { c.fu = Object.assign({}, c.fu || {}); c.fu.log = (c.fu.log || []).slice(); return c.fu; };

  CHG['dr.dx.st'] = function (el) {
    var o = edit(el); if (!o) return;
    var s1 = el.value; if (s1 === o.s) return;
    var c = C.withSt(X.clone(o.c), s1);
    fuOf(c).log.push(logE('st', 'وضعیت از «' + stN(FU, o.s) + '» به «' + stN(FU, s1) + '»' + (s1 === 'agr' ? ' — مقدار توافق: ' + plain(c.sec, c.agreed, c.unit) : '')));
    save(o, c);
  };
  CHG['dr.dx.own'] = function (el) { var o = edit(el); if (!o) return; var c = X.clone(o.c); fuOf(c).own = el.value.trim(); save(o, c); };
  CHG['dr.dx.next'] = function (el) { var o = edit(el); if (!o) return; var c = X.clone(o.c); fuOf(c).next = el.dataset.v || ''; save(o, c); };
  CHG['dr.dx.agreed'] = function (el) {
    var o = edit(el); if (!o) return;
    var c = X.clone(o.c), v = el.value;
    if (C.isNum(c.sec)) { var t = String(v).trim(); if (t === '') v = ''; else { var n = parseNum(t); if (isNaN(n) || n < 0) { toast('عدد نامعتبر', 'bad'); return render(); } v = n; } }
    c.agreed = v; fuOf(c).log.push(logE('st', 'مقدار توافق: ' + plain(c.sec, v, c.unit)));
    save(o, c);
  };
  ACT['dr.dx.tog'] = function (el) { var U = ui(), id = el.dataset.key + '|' + el.dataset.id; U.open = U.open === id ? '' : id; render(); };
  ACT['dr.dx.log'] = function (el) {
    var o = edit(el); if (!o) return;
    var ta = document.getElementById('dxLn'), dp = document.getElementById('dxLd');
    var note = ta ? ta.value.trim() : '', date = (dp && dp.dataset.v) || dn2iso(today());
    if (!note) return toast('شرح اقدام را بنویسید', 'bad');
    var c = X.clone(o.c); fuOf(c).log.push(logE('act', note, date));
    if (o.s === 'open') c.fu.st = 'fu';                  /* اقدام روی مورد در اختلاف یعنی پیگیری با کارفرما */
    save(o, c).then(function (x) { if (x) toast('اقدام ثبت شد', 'ok'); });
  };
  ACT['dr.dx.logdel'] = async function (el) {
    var o = edit(el); if (!o) return;
    var lid = el.dataset.l, l = ((o.c.fu && o.c.fu.log) || []).find(function (x) { return x.id === lid; }); if (!l) return;
    if (l.w !== S.db.uid && !drAdmin()) return toast('فقط ثبت‌کننده‌ی اقدام آن را حذف می‌کند', 'bad');
    if (!(await confirmDlg('این اقدام از تاریخچه حذف شود؟', { ok: 'حذف', danger: true }))) return;
    var c = X.clone(o.c); fuOf(c).log = c.fu.log.filter(function (x) { return x.id !== lid; });
    save(o, c);
  };
  ACT['dr.dx.f'] = function (el) { ui().f = el.dataset.arg || 'nd'; render(); };
  INP['dr.dx.q'] = function (el) { ui().q = el.value; clearTimeout(INP.dxT); INP.dxT = setTimeout(render, 220); };
  ACT['dr.dx.print'] = function () { drPrintHtml(register(), 'دفتر مغایرت‌های گزارش روزانه'); };

  /* اتصال به رویداد تأخیر و سرفصل ضرر و زیان */
  ACT['dr.dx.link'] = function (el) {
    var o = edit(el); if (!o) return;
    var P = S.P, f = o.c.fu || {}, heads = []; try { heads = clmOf(P).heads || []; } catch (e) { }
    var A = 'data-key="' + esc(o.key) + '" data-id="' + esc(o.c.id) + '"', pw = !!S.me.pw && !isRO();
    var dls = (P.delays || []).slice().sort(function (a, b) { return dlCode(P, a) < dlCode(P, b) ? -1 : 1; });
    modal({ title: 'اتصال به لایحه — ' + esc(cut(o.c.lab, 60)), body:
      '<p class="xs mut mb8">' + esc(fmtIso(o.r.date)) + ' — ' + esc(SEC[o.c.sec] || '') + ': ما ' + esc(plain(o.c.sec, o.c.ours, o.c.unit)) + '، کارفرما ' + esc(plain(o.c.sec, o.c.theirs, o.c.unit)) + '</p>'
      + '<div class="fld"><label>رویداد تأخیر</label><select id="dxDl"><option value="">— هیچ —</option>' + dls.map(function (d) { return '<option value="' + esc(d.id) + '"' + (f.dl === d.id ? ' selected' : '') + '>' + esc(dlCode(P, d)) + ' — ' + esc(cut(dlTitle(d), 70)) + '</option>'; }).join('') + '</select>'
      + '<div class="mt8">' + (pw ? '<button class="btn sm" data-act="dr.dx.mkdl" ' + A + '>' + ic('plus', 14) + ' ساخت رویداد تأخیر تازه از همین مغایرت</button>' : '<span class="hint">ساخت رویداد تأخیر به اجازه‌ی ویرایش پروژه نیاز دارد.</span>') + '</div></div>'
      + '<div class="fld"><label>سرفصل ضرر و زیان</label><select id="dxQn"><option value="">— هیچ —</option>' + heads.map(function (hh) { return '<option value="' + esc(hh.id) + '"' + (f.qn === hh.id ? ' selected' : '') + '>' + esc(hh.title || '') + (hh.on === false ? ' (غیرفعال)' : '') + '</option>'; }).join('') + '</select>'
      + (heads.length ? '<span class="hint">برای مغایرت‌هایی که اثر مالی دارند — مثلاً نفرات و ماشین‌آلات معطل یا مقداری که کارفرما کم کرده.</span>' : '<span class="hint">سرفصلی ساخته نشده؛ در زبانه‌ی «مطالبات مالی (ضرر و زیان)» سرفصل بسازید.</span>') + '</div>'
      + '<p class="hint">مورد باز با اتصال به «ارجاع به لایحه» می‌رود.</p>',
      foot: '<button class="btn" data-act="modal.close">انصراف</button><button class="btn pri" data-act="dr.dx.linksave" ' + A + '>' + ic('check', 16) + ' ذخیره</button>' });
  };
  function linkTo(o, dl, qn, why) {
    var P = S.P, c = X.clone(o.c), f = fuOf(c), was = o.s, parts = [];
    if (dl !== undefined && dl !== (f.dl || '')) { f.dl = dl; var d = dlOf(P, dl); parts.push(dl ? 'وصل به رویداد ' + (d ? dlCode(P, d) + ' «' + cut(dlTitle(d), 50) + '»' : '') : 'اتصال رویداد برداشته شد'); }
    if (qn !== undefined && qn !== (f.qn || '')) { f.qn = qn; var hh = hdOf(P, qn); parts.push(qn ? 'وصل به سرفصل «' + ((hh && hh.title) || '') + '»' : 'اتصال سرفصل برداشته شد'); }
    if (!parts.length) return Promise.resolve(null);
    if ((f.dl || f.qn) && (was === 'dec' || was === 'open' || was === 'fu')) { C.withSt(c, 'clm'); parts.push('وضعیت به «ارجاع به لایحه»'); }
    c.fu.log.push(logE('ln', (why ? why + ' — ' : '') + parts.join('؛ ')));
    return save(o, c);
  }
  ACT['dr.dx.linksave'] = function (el) {
    var o = edit(el); if (!o) return;
    var dl = ($('#dxDl') || {}).value || '', qn = ($('#dxQn') || {}).value || '';
    closeModal();
    linkTo(o, dl, qn).then(function (x) { if (x) toast('اتصال ثبت شد', 'ok'); });
  };
  /* رویداد تأخیر تازه با مشخصات همین مغایرت؛ پس از ذخیره‌ی رویداد، اتصال خودکار ثبت می‌شود */
  ACT['dr.dx.mkdl'] = function (el) {
    var o = edit(el); if (!o) return;
    if (!S.me.pw || isRO()) return toast('ساخت رویداد تأخیر به اجازه‌ی ویرایش پروژه نیاز دارد', 'bad');
    closeModal();
    var r = o.r, c = o.c, task = C.taskOf(r, c), no = '', un = '';
    try { no = drNo(r); un = drUnitShort(r.u); } catch (e) { }
    var desc = 'مغایرت گزارش روزانه‌ی ' + fmtIso(r.date) + ' (' + no + (un ? ' — ' + un : '') + ') با نسخه‌ی امضاشده‌ی کارفرما: ' + (SEC[c.sec] || '') + ' «' + c.lab + '» — ارسالی ما ' + plain(c.sec, c.ours, c.unit) + '، کارفرما ' + plain(c.sec, c.theirs, c.unit) + '.'
      + (c.why ? ' دلیل اعلام‌شده‌ی کارفرما: ' + c.why + '.' : '') + (c.note ? ' یادداشت ما: ' + c.note + '.' : '');
    S._dlPre = { title: cut('مغایرت ' + c.lab, 80), task: task, cat: 'emp', kind: 'rev', crit: '?', date: r.date, from: r.date, to: r.date, desc: desc };
    var pend = { key: o.key, id: c.id };
    S._dxPend = pend;
    ACT['dl.open']({ dataset: { task: task, new: '1' } });
    var m = S.modals[S.modals.length - 1]; if (m) { var oc = m.onClose; m.onClose = function () { if (S._dxPend === pend) S._dxPend = null; if (oc) oc(); }; }
  };
  var _dls = ACT['dl.save'];
  if (typeof _dls === 'function') ACT['dl.save'] = async function (el) {
    var pend = S._dxPend, P = S.P, before = new Set(((P && P.delays) || []).map(function (d) { return d.id; }));
    var res = await _dls.apply(this, arguments);
    try {
      if (pend && S.P === P) {
        var d = (P.delays || []).find(function (x) { return !before.has(x.id); });
        var o = d && find(pend.key, pend.id);
        if (o) { if (S._dxPend === pend) S._dxPend = null; await linkTo(o, d.id, undefined, 'رویداد تأخیر از همین مغایرت ساخته شد'); render(); }
      }
    } catch (e) { try { errLog(e, 'dx.mkdl'); } catch (x) { } }
    return res;
  };

  /* گزارش را از دفتر باز کن؛ با بستن گزارش به همین دفتر برگرد */
  ACT['dr.dx.open'] = function (el) {
    var r = S.dr.reps.get(el.dataset.key); if (!r) return toast('گزارش پیدا نشد', 'bad');
    var from = S.view === 'clm' ? (S.ui.clm.tab || 'dx') : '';
    drOpen(r); go('dr');
    if (from) S._dxRet = { key: X.key(r), tab: from };
  };
  var _back = ACT['dr.back'];
  if (typeof _back === 'function') ACT['dr.back'] = async function () {
    var ret = S._dxRet, k = S.drE && S.drE.key;
    var res = await _back.apply(this, arguments);
    if (ret && ret.key === k && !S.drE) { S._dxRet = null; S.ui.clm.tab = ret.tab; go('clm'); }
    return res;
  };
  try { var _go = go; go = function (v) { if (v !== 'dr') S._dxRet = null; return _go.apply(this, arguments); }; } catch (e) { }

  /* از گواهی کارفرما در گزارش، به ردیف همان مورد در دفتر */
  ACT['dr.dx.go'] = async function (el) {
    if (!canView('clm')) return toast('به «لایحه‌ی تأخیرات» دسترسی ندارید', 'bad');
    var E = S.drE;
    if (E && E.dirty && !E.ro && !(await confirmDlg('تغییرات ذخیره‌نشده دارید. بدون ذخیره خارج می‌شوید؟', { ok: 'خروج بدون ذخیره', danger: true }))) return;
    var o = find(el.dataset.key, el.dataset.id), U = ui();
    if (o) { U.open = o.key + '|' + o.c.id; if (!inF(U.f, o.s)) U.f = 'all'; U.q = ''; }
    if (S.drE) { try { clearTimeout(drAutoT); } catch (e) { } S.drE = null; S.ui.dr.view = ''; }
    S.ui.clm.tab = 'dx'; S.ui.tlm = 'pc'; go('clm');
    if (o) setTimeout(function () { var tr = document.getElementById('dx-' + o.c.id); if (tr && tr.scrollIntoView) tr.scrollIntoView({ block: 'center' }); }, 80);
  };

  /* ---------- نسخه‌ی چاپی دفتر در «گزارش‌ها» ---------- */
  try { if (!REP_TYPES.some(function (t) { return t[0] === 'cldisc'; })) REP_TYPES.push(['cldisc', 'مغایرت‌های گزارش روزانه با کارفرما']); } catch (e) { }
  function register() {
    try { if (!S.dr.loaded && typeof drInit === 'function') drInit(); } catch (e) { }
    var P = S.P, title = 'دفتر مغایرت‌های گزارش روزانه با کارفرما';
    if (!S.dr.loaded) return rHead(title, esc(P.info.name || '')) + '<p class="note">گزارش‌های روزانه در حال بارگذاری‌اند؛ چند لحظه بعد دوباره باز کنید.</p>';
    var all = items(P), n = counts(all);
    var cols = [['تاریخ گزارش', '', '8%'], ['واحد / شماره', '', '10%'], ['شرح', '', '17%'], ['ارسالی ما', 'n', '8%'], ['کارفرما', 'n', '8%'], ['دلیل کارفرما', '', '12%'], ['وضعیت', '', '9%'], ['مسئول / اقدام بعدی', '', '9%'], ['آخرین اقدام', '', '11%'], ['لایحه', '', '8%']];
    var line = function (o) {
      var r = o.r, c = o.c, f = c.fu || {}, la = lastAct(c), dl = dlOf(P, f.dl), hd = hdOf(P, f.qn), no = '', un = '';
      try { no = drNo(r); un = drUnitShort(r.u); } catch (e) { }
      var st = esc(stN(FU, o.s)) + (o.s === 'agr' ? '<br><span class="note">توافق: ' + C.fmtVal(c.sec, c.sec === 'txt' ? cut(c.agreed, 60) : c.agreed, c.unit) + '</span>' : '');
      return [esc(fmtIso(r.date)), esc(un) + '<br><span class="note">' + esc(no) + '</span>', '<span class="note">' + esc(SEC[c.sec] || '') + '</span><br>' + esc(c.lab),
        C.fmtVal(c.sec, c.sec === 'txt' ? cut(c.ours, 120) : c.ours, c.unit), C.fmtVal(c.sec, c.sec === 'txt' ? cut(c.theirs, 120) : c.theirs, c.unit), esc(c.why || '—'), st,
        esc(f.own || '—') + (f.next ? '<br><span class="note">' + esc(fmtIso(f.next)) + (overdue(o) ? ' — گذشته' : '') + '</span>' : ''),
        la ? esc(cut(la.note, 140)) + '<br><span class="note">' + esc(fmtIso(la.date)) + '</span>' : '—',
        (dl ? esc(dlCode(P, dl)) : '') + (hd ? (dl ? '<br>' : '') + '<span class="note">' + esc(hd.title || '') + '</span>' : '') || '—'];
    };
    var h = rHead(title, esc(P.info.name || '') + ' — تا ' + fmtD(today(), 'long'));
    h += rKv([['کل مغایرت‌ها', dg(n.all)], ['منتظر تصمیم ما', dg(n.dec)], ['در اختلاف', dg(n.open)], ['در پیگیری با کارفرما', dg(n.fu)], ['ارجاع به لایحه', dg(n.clm)], ['حل‌شده با توافق', dg(n.agr)], ['پذیرفته (عدد کارفرما)', dg(n.acc)], ['بسته‌شده بدون ادعا', dg(n.drop)], ['اقدام عقب‌افتاده', '<b>' + dg(n.late) + '</b>']]);
    [['موارد جاری — منتظر تصمیم، در اختلاف و در پیگیری', function (o) { return !!LIVE[o.s]; }],
      ['ارجاع به لایحه', function (o) { return o.s === 'clm'; }],
      ['حل‌شده', function (o) { return o.s === 'agr' || o.s === 'acc'; }],
      ['بسته‌شده بدون ادعا', function (o) { return o.s === 'drop'; }]].forEach(function (g) {
      var L = all.filter(g[1]); if (!L.length) return;
      h += '<h2>' + g[0] + ' (' + dg(L.length) + ')</h2>' + rTbl(cols, C.trs(cols, L.map(line)));
    });
    if (!all.length) h += '<p class="note">مغایرتی ثبت نشده است.</p>';
    h += '<p class="note" style="margin-top:12px">قاعده: عدد کارفرما فقط جایی ملاک پیشرفت است که پذیرفته یا روی آن توافق شده باشد. موارد در اختلاف، در پیگیری، ارجاع‌شده به لایحه و بسته‌شده با عدد ما در پیشرفت مانده‌اند؛ عدد ما هرگز رونویسی نمی‌شود و پشتوانه‌ی لایحه‌ی تأخیرات و مذاکره است.</p>';
    return h;
  }
  window.drClRegister = register;
  var _rh = window.reportHtml;
  if (typeof _rh === 'function') window.reportHtml = function () { if (S.ui && S.ui.rep && S.ui.rep.type === 'cldisc') return register(); return _rh.apply(this, arguments); };

  window.DRDX = { items: items, counts: counts, find: find, linkTo: linkTo, register: register, tab: dxTab, backing: backing };

  /* ---------- ظاهر ---------- */
  var css = document.createElement('style');
  css.textContent =
    '.dx .tbl td{vertical-align:top}.dx .lnk,.dx-bk .lnk,.sheet .lnk{border:0;background:none;padding:0;color:var(--brand);cursor:pointer;font:inherit;text-decoration:underline}' +
    '.dx tr.dx-g td{background:var(--stripe);padding-top:8px;padding-bottom:6px}' +
    '.dx tr.dx-r.on td{background:var(--hover)}' +
    '.dx tr.dx-x td{background:var(--hover);padding:8px 12px 12px}' +
    '.dx-xb{display:flex;flex-direction:column;gap:8px}.dx-full{font-size:13px;line-height:1.7}' +
    '.dx-log{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;font-size:13px}.dx-log li{border-inline-start:2px solid var(--line);padding-inline-start:8px}.dx-log li.mut{color:var(--ink3)}' +
    '.dx-bk{padding:3px 0;border-top:1px dashed var(--line2,var(--line))}.dx-bk:first-child{border-top:0}' +
    '.dx-bar .btn .xs{opacity:.75}.dx-bar .btn[aria-pressed="true"]{border-color:var(--brand);color:var(--brand);background:var(--brand-soft,var(--hover));font-weight:600}';
  document.head.appendChild(css);
})();

