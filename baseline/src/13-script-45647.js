
/* ====================================================================
   گواهی کارفرما روی گزارش روزانه
   --------------------------------------------------------------------
   دو سند جدا که هرگز در هم ادغام نمی‌شوند: گزارش روزانه‌ی ما — آنچه
   ثبت کردیم و فرستادیم، قفل و دست‌نخورده — و نسخه‌ی تأییدشده‌ی کارفرما
   با حذف‌ها و اصلاح‌هایش. تفاوت این دو خودش مدرک است: اگر کارفرما
   «۵ نفر بیکار به دلیل نرسیدن نقشه» را خط بزند و ما گزارش خودمان را با
   نسخه‌ی او یکی کنیم، مدرک لایحه‌ی تأخیرات خودمان را پاک کرده‌ایم.

   قاعده‌ی پیشرفت در یک جمله:
     عدد کارفرما فقط جایی ملاک است که ما پذیرفته باشیم؛ هر جای دیگر،
     عدد خودمان.
   یعنی تا کارفرما چیزی نگفته، یا گفته و هنوز تصمیم نگرفته‌ایم، یا گفته
   و نپذیرفته‌ایم — پیشرفت از عدد ما می‌آید. فقط «پذیرفتم» و «توافق روی
   مقدار دیگر» عدد را عوض می‌کنند، و همان روزِ خود گزارش عوض می‌کنند نه
   روز پذیرش، تا منحنی S پله‌ی مصنوعی نخورد. اگر دوره‌ی آن روز بسته شده
   باشد، تصمیمی که عدد را عوض کند ثبت نمی‌شود تا مدیر دوره را باز کند —
   همان قاعده‌ای که برای ویرایش و تأیید گزارش‌های دوره‌ی بسته هست.

   عدد ما هرگز رونویسی نمی‌شود، حتی بعد از پذیرش: آن عدد سند ادعای
   ماست. این لایه تأیید داخلی گزارش را هم باطل نمی‌کند و rev را تکان
   نمی‌دهد؛ لایه‌ای جدا روی گزارش است.

   موتور اندازه‌گیری دست نخورده است. پیش از هر محاسبه، گزارش‌هایی که
   تغییر پذیرفته‌شده دارند موقتاً با نسخه‌ی «مقدار مؤثر» عوض می‌شوند و
   بلافاصله بعد برمی‌گردند؛ چیزی ذخیره نمی‌شود و بقیه‌ی برنامه — ویرایشگر
   و چاپ — همان گزارش اصلی را می‌بینند.

   ذخیره از لایه‌ی parmis-dr-store.js می‌گذرد. پیگیری هر مغایرت در
   «دفتر مغایرت‌ها» (parmis-dr-dx.js) است و روی همین رکوردها می‌نشیند.
   ==================================================================== */
(function () {
  'use strict';
  if (!window.DRX) return;
  var X = window.DRX;

  var CL_ST = [['', 'ارسال‌نشده به کارفرما'], ['sent', 'ارسال‌شده — منتظر تأیید کارفرما'], ['ok', 'تأییدشده بدون اصلاح'], ['okm', 'تأییدشده با اصلاح'], ['rej', 'ردشده']];
  var ACC = [['', 'تصمیم گرفته نشده'], ['y', 'پذیرفتم'], ['n', 'نپذیرفتم — در اختلاف'], ['a', 'توافق روی مقدار دیگر']];
  var SEC = { wk: 'کار انجام‌شده', dv: 'تحویل مصالح', dk: 'مدرک', nm: 'نفرات', txt: 'متن گزارش' };
  var TXT = { sum: 'خلاصه‌ی کارهای انجام‌شده', iss: 'مشکلات، موانع و نیازها', nxt: 'برنامه‌ی روز بعد' };
  /* وضعیت پیگیری هر مغایرت؛ از تصمیم ما (acc) و پیگیری (fu.st) به دست می‌آید */
  var FU = [['dec', 'منتظر تصمیم ما'], ['open', 'در اختلاف'], ['fu', 'در پیگیری با کارفرما'], ['agr', 'حل‌شده با توافق'], ['clm', 'ارجاع به لایحه'], ['drop', 'بسته‌شده بدون ادعا'], ['acc', 'پذیرفته شد — عدد کارفرما']];
  var MAX_FILE = 4;

  var stN = function (L, k) { var x = L.find(function (z) { return z[0] === k; }); return x ? x[1] : k; };
  /* rTbl ردیف‌ها را HTML آماده می‌خواهد، نه آرایه‌ی خانه‌ها؛ کلاس ستون (مثل n برای عدد) از سرستون می‌آید */
  var trs = function (heads, rows) {
    return rows.map(function (cells) {
      return '<tr>' + cells.map(function (v, i) { var c = (heads[i] && heads[i][1]) || ''; return '<td' + (c ? ' class="' + c + '"' : '') + '>' + v + '</td>'; }).join('') + '</tr>';
    });
  };
  var num = function (v) { var n = +v; return isNaN(n) ? 0 : n; };
  var isNum = function (sec) { return sec === 'wk' || sec === 'dv' || sec === 'nm'; };
  var locked = function (r) { try { return typeof drLocked === 'function' && drLocked(r.date); } catch (e) { return false; } };
  var lockTxt = function () { try { return lockMsg(); } catch (e) { return 'دوره‌ی این گزارش بسته شده است'; } };

  /* مقدار مؤثر هر تغییر — همان قاعده‌ی یک‌جمله‌ای بالا */
  function eff(c) {
    if (c.acc === 'y') return c.theirs;
    if (c.acc === 'a') return c.agreed;
    return c.ours;
  }
  function fuSt(c) {
    if (c.acc === 'y') return 'acc';
    if (c.acc === 'a') return 'agr';
    if (!c.acc) return 'dec';
    var s = (c.fu && c.fu.st) || 'open';
    return s === 'fu' || s === 'clm' || s === 'drop' ? s : 'open';
  }
  /* تصمیم ما در گزارش و وضعیت پیگیری در دفتر یک چیزند؛ هر کدام عوض شود دیگری هم‌راستا می‌شود */
  function withAcc(c, acc) {
    c.acc = acc; c.fu = Object.assign({}, c.fu || {});
    if (acc === 'y') c.fu.st = 'acc';
    else if (acc === 'a') { c.fu.st = 'agr'; if (c.agreed === '' || c.agreed == null) c.agreed = c.theirs; }
    else if (acc === 'n') { if (['fu', 'clm', 'drop', 'open'].indexOf(c.fu.st) < 0) c.fu.st = 'open'; }
    else c.fu.st = 'dec';
    return c;
  }
  function withSt(c, s) {
    c.fu = Object.assign({}, c.fu || {});
    if (s === 'dec') c.acc = '';
    else if (s === 'acc') c.acc = 'y';
    else if (s === 'agr') { c.acc = 'a'; if (c.agreed === '' || c.agreed == null) c.agreed = c.theirs; }
    else c.acc = 'n';
    c.fu.st = s;
    return c;
  }
  var moves = function (a, b) { return String(eff(a)) !== String(eff(b)); };

  /* ---------- برچسب و مقدار هر ردیف گزارش ---------- */
  function stgName(k) {
    if (!k) return '(حذف شده)';
    try { var s = S.P.dr.est.find(function (x) { return x.k === k; }); return s ? s.n : k; } catch (e) { return k; }
  }
  function rowsOf(r) {
    var out = [];
    (r.wk || []).forEach(function (e) {
      if (!e.id) return;
      var it = e.w && typeof drCwOf === 'function' ? drCwOf(e.w) : null;
      var lab = (it ? it.ti : (e.wx || 'کار')) + (e.loc ? ' — ' + e.loc : '');
      out.push({ sec: 'wk', key: e.id, lab: lab, unit: it ? (it.u || '') : (e.wu || ''), v: num(e.v) });
    });
    (r.dv || []).forEach(function (e, k) {
      var q = e.q && typeof drQOf === 'function' ? drQOf(e.q) : null;
      out.push({ sec: 'dv', key: k + ':' + (e.q || ''), lab: q ? (q.title || q.ti || q.d || 'مصالح') : 'مصالح', unit: q ? (q.unit || q.u || '') : '', v: num(e.v) });
    });
    (r.dk || []).forEach(function (e) {
      var d = typeof drDocOf === 'function' ? drDocOf(e.d) : null;
      out.push({ sec: 'dk', key: e.d, lab: d ? (d.no + ' — ' + d.ti) : e.d, unit: '', v: e.stg || '' });
    });
    var heads = 0; try { heads = drHeads(r).n || 0; } catch (e) { }
    if (heads) out.push({ sec: 'nm', key: 'heads', lab: 'نفرات حاضر', unit: 'نفر', v: heads });
    Object.keys(TXT).forEach(function (k) {
      if ((r[k] || '').trim()) out.push({ sec: 'txt', key: k, lab: TXT[k], unit: '', v: r[k] });
    });
    return out;
  }
  function rowLive(r, c) { return rowsOf(r).some(function (x) { return x.sec === c.sec && x.key === c.key; }); }
  /* فعالیت WBS که هر ردیف به آن می‌رسد — برای رویداد تأخیری که از مغایرت ساخته می‌شود */
  function taskOf(r, c) {
    try {
      if (c.sec === 'wk') { var e = (r.wk || []).find(function (x) { return x.id === c.key; }); if (!e) return ''; if (e.w) { var it = drCwOf(e.w); return (it && it.t) || ''; } if (e.q) { var q = drQOf(e.q); return (q && q.task) || ''; } return ''; }
      if (c.sec === 'dv') { var e2 = (r.dv || [])[+String(c.key).split(':')[0]], q2 = e2 && e2.q && drQOf(e2.q); return (q2 && q2.task) || ''; }
      if (c.sec === 'dk') { var d = drDocOf(c.key); return (d && d.t) || ''; }
    } catch (x) { }
    return '';
  }

  /* ستون‌های عددی جدول‌ها چپ‌به‌راست‌اند؛ متن و واحد فارسی جدا می‌شود تا «۱۰۰ عدد» برعکس دیده نشود */
  function fmtVal(sec, v, unit) {
    var rtl = function (h) { return '<span dir="rtl">' + h + '</span>'; };
    if (sec === 'dk') return rtl(esc(stgName(v)));
    if (sec === 'txt') return rtl(esc(v || '—').replace(/\n/g, '<br>'));
    if (v === '' || v == null) return '—';
    return unit ? rtl(esc(fmtN(num(v), 2)) + ' ' + esc(unit)) : esc(fmtN(num(v), 2));
  }

  /* ---------- نسخه‌ی «مقدار مؤثر» برای موتور ---------- */
  function effCopy(r) {
    if (!X.has(r)) return r;
    var live = X.view(r).ch.filter(function (c) { return (c.acc === 'y' || c.acc === 'a') && (c.sec === 'wk' || c.sec === 'dv' || c.sec === 'dk'); });
    if (!live.length) return r;
    var e = Object.assign({}, r), pick = function (sec, key) { return live.find(function (c) { return c.sec === sec && c.key === key; }); };
    if (live.some(function (c) { return c.sec === 'wk'; })) e.wk = (r.wk || []).map(function (x) { var c = pick('wk', x.id); return c ? Object.assign({}, x, { v: num(eff(c)) }) : x; });
    if (live.some(function (c) { return c.sec === 'dv'; })) e.dv = (r.dv || []).map(function (x, k) { var c = pick('dv', k + ':' + (x.q || '')); return c ? Object.assign({}, x, { v: num(eff(c)) }) : x; });
    if (live.some(function (c) { return c.sec === 'dk'; })) e.dk = (r.dk || []).map(function (x) { var c = pick('dk', x.d); return c ? Object.assign({}, x, { stg: eff(c) || '' }) : x; });
    return e;
  }

  var _apply = window.drApply;
  if (typeof _apply === 'function') {
    window.drApply = function () {
      var sw = [];
      try {
        S.dr.reps.forEach(function (r, key) { var e = effCopy(r); if (e !== r) sw.push([key, r, e]); });
        sw.forEach(function (x) { S.dr.reps.set(x[0], x[2]); });
        return _apply.apply(this, arguments);
      } finally {
        sw.forEach(function (x) { S.dr.reps.set(x[0], x[1]); });   /* هیچ‌چیز ذخیره نمی‌شود */
      }
    };
  }

  /* ---------- پنل در ویرایشگر ---------- */
  /* وضعیت پیگیری زیر تصمیم ما، برای مواردی که به دفتر مغایرت‌ها رفته‌اند */
  function fuChip(r, c) {
    var s = fuSt(c), f = c.fu || {};
    if (s === 'dec' || s === 'acc') return '';
    if (s === 'agr' && !(f.own || f.dl || f.qn || (f.log || []).length)) return '';
    var link = false;
    try { link = (f.dl && (S.P.delays || []).some(function (d) { return d.id === f.dl; })) || (f.qn && (clmOf(S.P).heads || []).some(function (h) { return h.id === f.qn; })); } catch (e) { }
    return '<div class="xs mt4 cl-fu"><span class="chip ' + (s === 'agr' ? 'done' : s === 'drop' ? '' : s === 'clm' ? 'prog' : 'warn') + '"><i></i>' + esc(stN(FU, s)) + '</span>'
      + (f.own ? ' <span class="mut">مسئول: ' + esc(f.own) + '</span>' : '')
      + (link ? ' <span class="mut">· به لایحه وصل است</span>' : '')
      + (canView('clm') ? ' <button class="lnk" data-act="dr.dx.go" data-key="' + esc(X.key(r)) + '" data-id="' + esc(c.id) + '">پیگیری در دفتر مغایرت‌ها</button>' : '') + '</div>';
  }

  function panel(r) {
    var v = X.view(r), cl = v.hdr, ch = v.ch, ed = X.canEdit(r), dis = ed ? '' : ' disabled', lk = locked(r);
    var rows = rowsOf(r), used = {};
    ch.forEach(function (c) { used[c.sec + '|' + c.key] = 1; });
    var free = rows.filter(function (x) { return !used[x.sec + '|' + x.key]; });

    var head = '<div class="grid g3 cl-head">'
      + '<label><span class="xs mut">وضعیت نزد کارفرما</span><select class="cell" data-ch="dr.cl.f" data-f="st"' + dis + '>' + CL_ST.map(function (s) { return '<option value="' + s[0] + '"' + ((cl.st || '') === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></label>'
      + '<label><span class="xs mut">تاریخ ارسال به کارفرما</span>' + dpInput(cl.sd || '', 'data-ch="dr.cl.d" data-f="sd"' + dis) + '</label>'
      + '<label><span class="xs mut">شماره‌ی نامه / ترانسمیتال ارسال</span><input class="cell" value="' + esc(cl.sn || '') + '" data-ch="dr.cl.f" data-f="sn"' + dis + '></label>'
      + '<label><span class="xs mut">تاریخ تأیید کارفرما</span>' + dpInput(cl.ad || '', 'data-ch="dr.cl.d" data-f="ad"' + dis) + '</label>'
      + '<label><span class="xs mut">امضاکننده‌ی کارفرما</span><input class="cell" value="' + esc(cl.ab || '') + '" data-ch="dr.cl.f" data-f="ab"' + dis + '></label>'
      + '<label><span class="xs mut">شماره‌ی عطف کارفرما</span><input class="cell" value="' + esc(cl.an || '') + '" data-ch="dr.cl.f" data-f="an"' + dis + '></label>'
      + '</div>';

    var tbl = '';
    if (ch.length) {
      tbl = '<div class="twrap free mt8"><table class="tbl dense cl-tbl"><thead><tr><th>بخش</th><th style="min-width:180px">شرح</th><th>ارسالی ما</th><th>کارفرما</th><th style="min-width:140px">دلیل کارفرما</th><th style="min-width:170px">تصمیم ما</th><th>مقدار مؤثر</th><th></th></tr></thead><tbody>'
        + ch.map(function (c) {
          var gone = !rowLive(r, c), A = 'data-ch="dr.cl.c" data-id="' + esc(c.id) + '"';
          var their = c.sec === 'dk'
            ? '<select class="cell" ' + A + ' data-f="theirs"' + dis + '><option value=""' + (!c.theirs ? ' selected' : '') + '>(حذف شده)</option>' + S.P.dr.est.map(function (s) { return '<option value="' + s.k + '"' + (c.theirs === s.k ? ' selected' : '') + '>' + esc(s.n) + '</option>'; }).join('') + '</select>'
            : c.sec === 'txt'
              ? '<textarea class="cell" rows="2" ' + A + ' data-f="theirs"' + dis + '>' + esc(c.theirs || '') + '</textarea>'
              : '<input class="cell numi" value="' + esc(c.theirs === '' || c.theirs == null ? '' : fmtN(num(c.theirs), 2)) + '" ' + A + ' data-f="theirs"' + dis + ' style="width:90px">';
          var agreed = c.acc === 'a'
            ? (c.sec === 'dk'
              ? '<select class="cell mt4" ' + A + ' data-f="agreed"' + dis + '>' + S.P.dr.est.map(function (s) { return '<option value="' + s.k + '"' + (c.agreed === s.k ? ' selected' : '') + '>' + esc(s.n) + '</option>'; }).join('') + '</select>'
              : c.sec === 'txt'
                ? '<textarea class="cell mt4" rows="2" placeholder="متن توافق‌شده" ' + A + ' data-f="agreed"' + dis + '>' + esc(c.agreed || '') + '</textarea>'
                : '<input class="cell numi mt4" placeholder="مقدار توافق" value="' + esc(c.agreed === '' || c.agreed == null ? '' : fmtN(num(c.agreed), 2)) + '" ' + A + ' data-f="agreed"' + dis + ' style="width:90px">')
            : '';
          var e = eff(c), changed = String(e) !== String(c.ours);
          return '<tr class="' + (c.acc === 'n' ? 'cl-dis' : c.acc === '' ? 'cl-pend' : '') + '">'
            + '<td class="nw">' + esc(SEC[c.sec] || c.sec) + '</td>'
            + '<td>' + esc(c.lab) + (gone ? '<div class="xs bad">این ردیف در نسخه‌ی فعلی گزارش نیست</div>' : '') + '</td>'
            + '<td class="num">' + fmtVal(c.sec, c.ours, c.unit) + '</td>'
            + '<td>' + their + '</td>'
            + '<td><input class="cell" value="' + esc(c.why || '') + '" placeholder="دلیل اعلام‌شده" ' + A + ' data-f="why"' + dis + '></td>'
            + '<td><select class="cell" ' + A + ' data-f="acc"' + dis + '>' + ACC.map(function (a) { return '<option value="' + a[0] + '"' + ((c.acc || '') === a[0] ? ' selected' : '') + '>' + a[1] + '</option>'; }).join('') + '</select>' + agreed
            + '<input class="cell mt4" value="' + esc(c.note || '') + '" placeholder="یادداشت ما" ' + A + ' data-f="note"' + dis + '>' + fuChip(r, c) + '</td>'
            + '<td class="num"><b class="' + (changed ? 'warnc' : '') + '">' + fmtVal(c.sec, e, c.unit) + '</b></td>'
            + '<td>' + (ed ? '<button class="btn sm danger" data-act="dr.cl.del" data-id="' + esc(c.id) + '" title="حذف">×</button>' : '') + '</td>'
            + '</tr>';
        }).join('') + '</tbody></table></div>';
    }

    var add = ed && free.length
      ? '<div class="row gap4 mt8"><select class="cell" data-ch="dr.cl.add" style="max-width:420px"><option value="">+ ثبت تغییر کارفرما روی ردیف…</option>'
        + free.map(function (x) { return '<option value="' + esc(x.sec + '|' + x.key) + '">' + esc((SEC[x.sec] || '') + ' — ' + x.lab) + '</option>'; }).join('') + '</select></div>'
      : '';

    var files = v.file.map(function (f) {
      var s = X.img(f.up, f.id);
      return '<figure>' + (s ? '<img src="' + s + '" alt="نسخه‌ی امضاشده‌ی کارفرما" data-act="dr.imgview" data-key="' + esc(f.up + '|' + f.id) + '" style="cursor:zoom-in">' : '<span class="xs mut">…</span>')
        + (ed ? '<button class="x" data-act="dr.cl.fdel" data-id="' + esc(f.id) + '" title="حذف">×</button>' : '') + '</figure>';
    }).join('');
    var fileBox = '<div class="mt8"><span class="xs mut">اسکن نسخه‌ی امضاشده‌ی کارفرما</span>'
      + (files ? '<div class="dr-imgs mt4">' + files + '</div>' : '')
      + (ed && v.file.length < MAX_FILE ? '<button class="btn sm mt4" data-act="dr.cl.file">افزودن صفحه‌ی اسکن</button>' : '')
      + '</div>';

    var n = { y: 0, n: 0, a: 0, p: 0 };
    ch.forEach(function (c) { if (c.acc === 'y') n.y++; else if (c.acc === 'n') n.n++; else if (c.acc === 'a') n.a++; else n.p++; });
    var sum = ch.length
      ? '<span class="xs mut">' + dg(ch.length) + ' تغییر — پذیرفته ' + dg(n.y) + ' · توافق ' + dg(n.a) + ' · در اختلاف ' + dg(n.n) + (n.p ? ' · <b class="warnc">بی‌تصمیم ' + dg(n.p) + '</b>' : '') + '</span>'
      : '';

    return '<div class="sheet mb12 cl"><div class="sh"><h3>گواهی کارفرما</h3>' + sum + '</div><div class="sb">'
      + (lk && ed ? '<div class="banner warn mb8"><div class="xs">' + esc(lockTxt()) + ' ثبت تاریخ‌ها، اسکن و یادداشت آزاد است؛ تصمیمی که عدد پیشرفت را عوض کند ثبت نمی‌شود.</div></div>' : '')
      + head + tbl + add + fileBox
      + '<p class="hint mt8">عدد کارفرما فقط جایی به پیشرفت می‌رود که «پذیرفتم» یا «توافق» زده باشید؛ هر جای دیگر عدد خودمان ملاک است. «نپذیرفتم» و موارد بی‌تصمیم به «دفتر مغایرت‌ها» در کنترل پروژه (تأخیرات، لایحه و دستور کار) می‌روند تا پیگیری و در صورت لزوم به لایحه وصل شوند. این بخش تأیید داخلی گزارش را باطل نمی‌کند.</p>'
      + '</div></div>';
  }

  /* ---------- جا دادن در ویرایشگر، پیش از الحاقیه‌ها ---------- */
  function cur() { var E = S.drE; return E ? (S.dr.reps.get(E.key) || E.doc) : null; }
  var _ed = window.drEditor;
  if (typeof _ed === 'function') {
    window.drEditor = function () {
      var h = _ed.apply(this, arguments);
      try {
        var E = S.drE; if (!E || E.isNew) return h;
        var r = cur(); if (!r || r.st !== 'sent' || E.doc.st !== 'sent') return h;
        var p = panel(r), at = h.indexOf('<div class="sheet mb12 dra">');
        return at < 0 ? h + p : h.slice(0, at) + p + h.slice(at);
      } catch (e) { try { errLog(e, 'cl.ed'); } catch (x) { } return h; }
    };
  }

  /* ---------- اقدام‌ها ---------- */
  function edR() { var r = cur(); if (r && X.canEdit(r)) return r; toast('برای این گزارش نمی‌توانید گواهی کارفرما ثبت کنید', 'bad'); render(); return null; }
  function chOf(r, id) { return X.view(r).ch.find(function (c) { return c.id === id; }); }
  /* ذخیره‌ی یک تغییر، با قاعده‌ی دوره‌ی بسته */
  function putCh(r, c0, c1) {
    if (locked(r) && moves(c0, c1)) { toast(lockTxt(), 'bad'); render(); return Promise.resolve(null); }
    return X.put(r, 'ch', c1).catch(function (e) { X.err(e); render(); });
  }

  CHG['dr.cl.f'] = function (el) { var r = edR(); if (!r) return; X.hdr(r, el.dataset.f, el.value.trim()).catch(function (e) { X.err(e); render(); }); };
  CHG['dr.cl.d'] = function (el) { var r = edR(); if (!r) return; X.hdr(r, el.dataset.f, el.dataset.v || '').catch(function (e) { X.err(e); render(); }); };

  CHG['dr.cl.add'] = function (el) {
    var r = edR(); if (!r || !el.value) return;
    var p = el.value.split('|'), sec = p[0], key = p.slice(1).join('|');
    var x = rowsOf(r).find(function (z) { return z.sec === sec && z.key === key; }); if (!x) return;
    if (X.view(r).ch.some(function (c) { return c.sec === sec && c.key === key; })) return render();
    var c = X.fresh('c', { sec: sec, key: key, lab: x.lab, unit: x.unit, ours: x.v, theirs: x.v, acc: '', agreed: '', why: '', note: '', fu: { st: 'dec' } });
    var st = X.view(r).hdr.st;
    X.put(r, 'ch', c).then(function () { if (!st || st === 'ok' || st === 'sent') return X.hdr(r, 'st', 'okm'); }).catch(function (e) { X.err(e); render(); });
  };

  CHG['dr.cl.c'] = function (el) {
    var r = edR(); if (!r) return;
    var c0 = chOf(r, el.dataset.id); if (!c0) return render();
    var f = el.dataset.f, v = el.value, c = X.clone(c0);
    if ((f === 'theirs' || f === 'agreed') && isNum(c.sec)) {
      var t = String(v).trim();
      if (t === '') v = '';
      else { var n = parseNum(t); if (isNaN(n) || n < 0) { toast('عدد نامعتبر', 'bad'); return render(); } v = n; }
    }
    if (f === 'acc') withAcc(c, v);
    else c[f] = v;
    putCh(r, c0, c);
  };

  ACT['dr.cl.del'] = async function (el) {
    var r = edR(); if (!r) return;
    var c = chOf(r, el.dataset.id); if (!c) return;
    if (locked(r) && String(eff(c)) !== String(c.ours)) return toast(lockTxt(), 'bad');
    var linked = c.fu && (c.fu.dl || c.fu.qn || (c.fu.log || []).length);
    if (!(await confirmDlg('این ردیف از گواهی کارفرما حذف شود؟' + (linked ? ' پیگیری‌ها و اتصال آن به لایحه هم برداشته می‌شود.' : ''), { ok: 'حذف', danger: true }))) return;
    X.del(r, 'ch', c.id).catch(function (e) { X.err(e); render(); });
  };

  ACT['dr.cl.file'] = function () {
    var r = edR(); if (!r) return;
    if (X.view(r).file.length >= MAX_FILE) return toast('حداکثر ' + dg(MAX_FILE) + ' صفحه', 'bad');
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = async function () {
      var files = Array.from(inp.files || []).slice(0, MAX_FILE - X.view(r).file.length); inp.remove();
      var n = 0;
      for (var i = 0; i < files.length; i++) {
        try {
          var id = await X.upload(files[i], r);
          if (!id) { toast('«' + esc(files[i].name) + '» بیش از حد بزرگ است', 'bad'); continue; }
          await X.put(r, 'file', Object.assign(X.fresh('f'), { id: id, up: S.db.uid })); n++;
        } catch (e) { X.err(e); break; }
      }
      if (n) toast(dg(n) + ' صفحه اضافه شد', 'ok');
    };
    inp.click();
  };

  ACT['dr.cl.fdel'] = async function (el) {
    var r = edR(); if (!r) return; var id = el.dataset.id;
    var f = X.view(r).file.find(function (x) { return x.id === id; }); if (!f) return;
    try { await X.del(r, 'file', id); await X.unload(f.up, id); } catch (e) { X.err(e); }
  };

  /* ---------- چاپ گزارش روزانه ---------- */
  var _rep = window.drRepHtml;
  if (typeof _rep === 'function') {
    window.drRepHtml = function (r, opts) {
      var v = X.view(r), cl = v.hdr, ch = v.ch, mine = {};
      v.file.forEach(function (f) { mine[f.id] = 1; });
      var keep = r.img;
      if (Array.isArray(keep) && Object.keys(mine).length) r.img = keep.filter(function (id) { return !mine[id]; });
      var h;
      try { h = _rep.call(this, r, opts); } finally { r.img = keep; }
      if (!cl.st && !ch.length && !v.file.length) return h;

      var sec = '<h2>گواهی کارفرما</h2>' + rKv([
        ['وضعیت', esc(stN(CL_ST, cl.st || ''))],
        ['ارسال به کارفرما', (cl.sd ? fmtD(iso2dn(cl.sd)) : '—') + (cl.sn ? ' — ' + esc(cl.sn) : '')],
        ['تأیید کارفرما', (cl.ad ? fmtD(iso2dn(cl.ad)) : '—') + (cl.ab ? ' — ' + esc(cl.ab) : '') + (cl.an ? ' — عطف ' + esc(cl.an) : '')]
      ]);
      var ph = [['بخش', '', '12%'], ['شرح', '', '24%'], ['ارسالی ما', 'n', '12%'], ['کارفرما', 'n', '12%'], ['دلیل کارفرما', '', '16%'], ['تصمیم ما', '', '12%'], ['مقدار مؤثر', 'n', '12%']];
      if (ch.length) sec += rTbl(ph, trs(ph,
        ch.map(function (c) {
          return [esc(SEC[c.sec] || c.sec), esc(c.lab), fmtVal(c.sec, c.ours, c.unit), fmtVal(c.sec, c.theirs, c.unit), esc(c.why || '—'),
            esc(stN(ACC, c.acc || '')) + (c.acc === 'a' ? '<br>' + fmtVal(c.sec, c.agreed, c.unit) : '') + (c.note ? '<br><span class="note">' + esc(c.note) + '</span>' : ''),
            '<b>' + fmtVal(c.sec, eff(c), c.unit) + '</b>'];
        })));
      var imgs = v.file.map(function (f) { return S.dr.img.get(f.up + '|' + f.id); }).filter(Boolean);
      if (imgs.length) sec += '<div class="dr-pimgs">' + imgs.map(function (s) { return '<img src="' + s + '" alt="">'; }).join('') + '</div>';

      var at = h.lastIndexOf('<h2>الحاقیه‌ها</h2>');
      if (at < 0) at = h.lastIndexOf('<div class="dr-sig">');
      return at < 0 ? h + sec : h.slice(0, at) + sec + h.slice(at);
    };
  }

  /* برای دفتر مغایرت‌ها، بازرسی و آزمون */
  window.DRCL = { CL_ST: CL_ST, ACC: ACC, SEC: SEC, FU: FU, stN: stN, trs: trs, num: num, isNum: isNum, eff: eff, fuSt: fuSt, withAcc: withAcc, withSt: withSt, moves: moves,
    locked: locked, lockTxt: lockTxt, rowsOf: rowsOf, rowLive: rowLive, taskOf: taskOf, fmtVal: fmtVal, stgName: stgName, effCopy: effCopy };
  window.drClEff = effCopy;

  /* ---------- ظاهر ---------- */
  var css = document.createElement('style');
  css.textContent =
    '.cl-head label{display:flex;flex-direction:column;gap:3px}' +
    '.cl-tbl td{vertical-align:top}.cl-tbl textarea{min-width:160px}' +
    '.cl-tbl tr.cl-dis td{background:color-mix(in srgb,var(--bad) 7%,transparent)}' +
    '.cl-tbl tr.cl-pend td{background:color-mix(in srgb,var(--warn) 7%,transparent)}' +
    '.cl-fu .lnk{border:0;background:none;padding:0;color:var(--brand);cursor:pointer;font:inherit;text-decoration:underline}' +
    '.warnc{color:var(--warn)}';
  document.head.appendChild(css);
})();

