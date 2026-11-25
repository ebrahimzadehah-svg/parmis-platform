
/* ====================================================================
   نقاط عطف: «تاریخ برنامه» همان برنامه‌ی زمان‌بندی (WBS)
   --------------------------------------------------------------------
   صفحه‌ی نقاط عطف تاریخ برنامه و «عقب از موعد» را فقط از برنامه‌ی مبنا
   می‌خواند. وقتی تاریخ نقطه‌ی عطف در WBS (یا با «ویرایش» همین صفحه)
   عوض می‌شد، این صفحه همان تاریخ قبلی و همان وضعیت را نشان می‌داد، در
   حالی که WBS، گانت و گزارش چاپی نقاط عطف از برنامه‌ی جاری می‌خوانند.

   حالا مثل روال استاندارد کنترل پروژه هر سه تاریخ کنار هم است:
   · تاریخ برنامه = برنامه‌ی جاری (همان ستون «پایان» در WBS)؛ با هر تغییر
     برنامه همین‌جا عوض می‌شود. اگر پیش‌بینی با پیشرفت فعلی کارهای
     پیش‌نیاز دیرتر است، زیرش با رنگ قرمز می‌آید (مثل ستون «پیش‌بینی» WBS).
   · تاریخ مبنا = برنامه‌ی مبنا (نسخه‌ی ثبت‌شده)؛ با ویرایش WBS عوض
     نمی‌شود و فقط با «بازنگری مبنا» تغییر می‌کند.
   · وضعیت «عقب از موعد» و «انجام با تأخیر» نسبت به تاریخ برنامه (مثل WBS).
   · «انحراف از مبنا» فاصله‌ی تاریخ برنامه (یا تاریخ واقعی) با مبناست. علت
     و مدرک تأخیر برای لایحه همچنان نسبت به مبنا خواسته می‌شود؛ منطق
     لایحه‌ی تأخیرات دست نخورده است.
   ==================================================================== */
(function () {
  'use strict';
  if (typeof VIEWS !== 'object' || !VIEWS.ms || typeof dlRef !== 'function' || typeof dlLate !== 'function') return;

  function render() {
    var P = S.P, R = S.R, u = S.ui.ms = S.ui.ms || { flt: 'all' };
    if (!P || !R) return '';
    var ref = dlRef(), list = [];
    R.C.forEach(function (c, i) { if (!c.sum && P.tasks[i].ms) list.push(i); });
    var own = function (i) { return P.tasks[i].owner || '—'; };
    var pf = function (i) { return R.C[i].ef; }; /* برنامه‌ی جاری — همان WBS */
    var bf = function (i) { var r = ref.get(P.tasks[i].id); return r && r.f != null ? r.f : (R.C[i].bf != null ? R.C[i].bf : R.C[i].ef); };
    var af = function (i) { return P.tasks[i].af ? iso2dn(P.tasks[i].af) : null; };
    var isDone = function (i) { return R.C[i].st === 'done'; };
    /* انجام‌شده: نسبت به مبنا (تعهد قراردادی، مثل لایحه)؛ انجام‌نشده: «عقب از موعد» نسبت به تاریخ برنامه (مثل WBS) */
    var stat = function (i) { return isDone(i) ? (af(i) != null && af(i) > bf(i) ? 'donelate' : 'done') : (S.asOf > pf(i) ? 'late' : 'plan'); };
    var when = function (i) { return isDone(i) ? (af(i) != null ? af(i) : bf(i)) : pf(i); };
    var base = dlHasBase(), rev = base && P.baseline.rev != null ? 'Rev.' + dg(P.baseline.rev) : '';
    /* بدون مبنا: مرجع همان برنامه‌ی جاری است؛ تاریخ را در برنامه جابه‌جا کنید، تأخیر هم برداشته می‌شود */
    if (!base) bf = pf;
    var vb = function (i) { var a = af(i); if (isDone(i)) return a != null ? a - bf(i) : null; return base ? pf(i) - bf(i) : null; };
    var filt = list.filter(function (i) {
      var o = own(i), s = stat(i), v = vb(i);
      switch (u.flt) {
        case 'k': return o === 'کارفرما'; case 'p': return o === 'پیمانکار';
        case 'late': return s === 'late' || s === 'donelate' || (v != null && v > 0);
        case 'done': return s === 'done' || s === 'donelate';
        case 'open': return s === 'plan' || s === 'late';
        default: return true;
      }
    }).sort(function (a, b) { return when(a) - when(b) || bf(a) - bf(b); });
    var sm = function (o) {
      var l = list.filter(function (i) { return o == null || own(i) === o; });
      return { n: l.length, d: l.filter(function (i) { return isDone(i); }).length, l: l.filter(function (i) { return stat(i) === 'late'; }).length, dl: l.filter(function (i) { return stat(i) === 'donelate'; }).length, b: l.filter(function (i) { return !isDone(i) && pf(i) > bf(i); }).length };
    };
    var card = function (t, x) {
      var bad = [x.l ? dg(x.l) + ' عقب از موعد' : '', x.dl ? dg(x.dl) + ' با تأخیر انجام شده' : ''].filter(Boolean).join(' · ');
      return '<div class="kpi"><label>' + t + '</label><div class="n">' + dg(x.d) + ' <span class="sm mut">از ' + dg(x.n) + '</span></div><div class="s">'
        + (bad ? '<b class="bad">' + bad + '</b>' : 'بدون تأخیر') + (x.b ? '<div class="xs" style="color:var(--warn)">' + dg(x.b) + ' انجام‌نشده با تاریخ برنامه‌ی دیرتر از مبنا</div>' : '') + '</div></div>';
    };
    var covCell = function (i) {
      var L = dlLate(i); if (!L) return '<span class="mut3">—</span>';
      var cv = dlCov(P.tasks[i], L);
      return cv.miss.length ? cv.miss.slice(0, 2).map(function (m) { return '<span class="chip warn"><i></i>' + esc(m) + '</span>'; }).join(' ') + ' <button class="btn sm" data-act="' + (cv.d ? 'dl.open' : 'dl.late') + '" ' + (cv.d ? 'data-id="' + cv.d.id + '"' : 'data-i="' + i + '"') + '>' + (cv.d ? 'تکمیل' : 'ثبت علت') + '</button>'
        : '<span class="chip done"><i></i>' + esc(DL_CAT[cv.d.cat] || 'ثبت شد') + '</span> <button class="ib" data-act="dl.open" data-id="' + cv.d.id + '" aria-label="مشاهده">' + ic('edit', 13) + '</button>';
    };
    var chip = function (s) { return s === 'donelate' ? '<span class="chip warn"><i></i>انجام با تأخیر</span>' : s === 'late' ? '<span class="chip late"><i></i>عقب از موعد</span>' : stChip(s === 'plan' ? 'notstarted' : s, true); };
    var lock = typeof pgRepSet === 'function' && pgRepSet();
    var head = '<div class="vh"><div><h1>نقاط عطف</h1><p>تصمیم‌ها و تأییدهای کارفرما، صدور مجوزها، تحویل‌ها و تسویه — به تفکیک مسئول. «تاریخ برنامه» همان تاریخ برنامه‌ی زمان‌بندی (WBS) است و با هر تغییر برنامه همین‌جا عوض می‌شود؛ «عقب از موعد» یعنی این تاریخ گذشته و نقطه‌ی عطف انجام نشده. '
      + (base ? '«انجام با تأخیر» یعنی دیرتر از مبنا انجام شده. «انحراف از مبنا» فاصله با برنامه‌ی مبنا' + (rev ? ' (' + rev + ')' : '') + ' است؛ نقطه‌ی عطفی که از مبنا عقب افتاده باید علت و مدرکش ثبت شود تا در لایحه‌ی تأخیرات بیاید.'
        : 'هنوز برنامه‌ی مبنا ثبت نشده است؛ تا ثبت آن، همه‌چیز با همین برنامه سنجیده می‌شود و با جابه‌جا کردن تاریخ در برنامه، تأخیر هم برداشته می‌شود. «انحراف» برای انجام‌شده‌ها فاصله‌ی تاریخ واقعی با تاریخ برنامه است.')
      + (lock ? ' تاریخ انجام از گزارش روزانه‌ی واحد مربوط (تیک «تکمیل شد») می‌آید؛ صورتجلسه یا مدرک انجام را همین‌جا پیوست کنید.' : '') + '</p></div></div>';
    var nb = list.filter(function (i) { return !isDone(i) && pf(i) > bf(i); }).length;
    var note = nb && base && !isRO() ? '<div class="banner mb12" style="border-inline-start-color:var(--warn)">' + ic('flag', 18) + '<div>تاریخ برنامه‌ی ' + dg(nb) + ' نقطه‌ی عطف انجام‌نشده دیرتر از مبناست. اگر تاریخ‌های تازه مصوب کارفرماست (مثلاً برنامه‌ی بازنگری‌شده یا تمدید)، برنامه‌ی مبنا را با ذکر دلیل بازنگری کنید تا انحراف‌ها از نو سنجیده شوند؛ اگر مصوب نیست، مبنا همان می‌ماند و انحراف نشان‌دهنده‌ی تأخیر است.</div><button class="btn sm" data-act="ms.blgo" style="flex:none">بازنگری مبنا</button></div>' : '';
    var rows = filt.map(function (i, k2) {
      var c = R.C[i], t = P.tasks[i], s = stat(i), v = vb(i), dn = isDone(i);
      var fc = !dn && c.xf != null && c.xf > pf(i) ? '<div class="xs bad" title="با پیشرفت فعلی کارهای پیش‌نیاز">پیش‌بینی ' + fmtD(c.xf) + '</div>' : '';
      var late = dn && s === 'donelate' ? '<div class="xs mut3">' + dg(af(i) - bf(i)) + ' روز بعد از ' + (base ? 'مبنا' : 'تاریخ برنامه') + '</div>' : !dn && s === 'late' ? '<div class="xs mut3">' + dg(S.asOf - pf(i)) + ' روز از تاریخ برنامه گذشته</div>' : '';
      var actCell = typeof pgLock === 'function' && pgLock(t.id)
        ? (t.af ? '<b>' + fmtD(iso2dn(t.af)) + '</b>' : '<span class="mut3">—</span>') + '<div class="xs mut3">از گزارش روزانه</div>'
        : dpInput(t.af || '', 'data-ch="ms.af" data-id="' + t.id + '" aria-label="تاریخ واقعی"');
      return '<tr><td class="n mut3">' + dg(k2 + 1) + '</td><td class="num sm" style="direction:rtl">' + dg(c.wbs) + '</td><td class="nm"><i class="dia" style="margin-inline-end:6px"></i>' + esc(t.name) + msEdBtns(t.id) + '</td>'
        + '<td><span class="tag ' + (t.owner === 'کارفرما' ? 'k' : 'p') + '">' + esc(own(i)) + '</span></td>'
        + '<td class="n">' + (dn ? '<span class="mut">' + fmtD(pf(i)) + '</span>' : '<b>' + fmtD(pf(i)) + '</b>') + fc + '</td>'
        + (base ? '<td class="n mut">' + fmtD(bf(i)) + '</td>' : '')
        + '<td>' + actCell + '</td>'
        + '<td class="n ' + (v > 0 ? 'bad' : v < 0 ? 'ok' : '') + '">' + (v == null ? '—' : (v > 0 ? '+' : '') + dg(v)) + '</td>'
        + '<td>' + chip(s) + late + '</td><td>' + covCell(i) + '</td><td>' + msDocCell(t.id, dn) + '</td></tr>';
    }).join('');
    return head + note
      + '<div class="kpis mb12" style="max-width:900px">' + card('نقاط عطف کارفرما', sm('کارفرما')) + card('نقاط عطف پیمانکار', sm('پیمانکار')) + card('همه', sm(null)) + '</div>'
      + '<div class="acts mb8"><div class="seg" role="group" aria-label="فیلتر">' + [['all', 'همه'], ['k', 'کارفرما'], ['p', 'پیمانکار'], ['open', 'انجام‌نشده'], ['late', 'با تأخیر'], ['done', 'انجام‌شده']].map(function (f) { return '<button data-act="ms.flt" data-arg="' + f[0] + '" class="' + (u.flt === f[0] ? 'on' : '') + '">' + f[1] + '</button>'; }).join('') + '</div></div>'
      + '<div class="twrap"><table class="tbl dense"><thead><tr><th class="n">#</th><th>کد</th><th style="min-width:280px">نقطه‌ی عطف</th><th>مسئول</th>'
      + '<th class="n" title="تاریخ برنامه‌ی جاری — همان ستون «پایان» در برنامه‌ی زمان‌بندی (WBS)">تاریخ برنامه</th>' + (base ? '<th class="n" title="تاریخ برنامه‌ی مبنا؛ با ویرایش برنامه عوض نمی‌شود">تاریخ مبنا</th>' : '')
      + '<th style="min-width:130px">تاریخ واقعی</th>' + (base ? '<th class="n" title="تاریخ برنامه (یا تاریخ واقعی) منهای تاریخ مبنا، به روز">انحراف از مبنا</th>' : '<th class="n" title="برای انجام‌شده‌ها: تاریخ واقعی منهای تاریخ برنامه، به روز">انحراف</th>') + '<th>وضعیت</th><th style="min-width:200px">علت تأخیر و مستندات</th><th style="min-width:190px" title="صورتجلسه، نامه یا مدرک این نقطه‌ی عطف">مدرک انجام / صورتجلسه</th></tr></thead><tbody>'
      + (rows || '<tr><td colspan="' + (base ? 11 : 10) + '" class="empty">نقطه‌ی عطفی در این فیلتر نیست</td></tr>') + '</tbody></table></div>';
  }

  /* جایگزینی با نگه‌داشتن فیلترهای ثبت‌شده‌ی صفحه (مثل دکمه‌ی «نقطه‌ی عطف») */
  try {
    var old = (typeof VW_L === 'object' && VW_L.ms) ? VW_L.ms.slice() : [];
    VIEWS.ms.render = render;
    if (typeof viewFilter === 'function') old.forEach(function (fn) { viewFilter('ms', fn); });
  } catch (e) { try { errLog(e, 'ms.v'); } catch (x) { } }

  ACT['ms.blgo'] = function () { S.ui.chg = Object.assign({}, S.ui.chg, { tab: 'bl', open: null }); S.ui.tlm = 'pc'; go('chg'); };

  /* لایحه: ستون مرجع در جدول فعالیت‌های تأخیردار همان مبناست */
  var _ls = window.dlLateSheet;
  if (typeof _ls === 'function') window.dlLateSheet = function () { return String(_ls.apply(this, arguments)).replace('>پایان طبق برنامه<', '>پایان طبق مبنا<'); };
})();

