
/* ====================================================================
   ترانسمیتال: فهرست مدارک از گزارش‌های روزانه
   --------------------------------------------------------------------
   مهندس در گزارش روزانه مدرک را «تهیه‌شده و تأیید داخلی — آماده‌ی ارسال»
   می‌زند و گزارش تأیید می‌شود. از همان لحظه مدرک منتظر ترانسمیتال است.
   پس وقتی ترانسمیتال تازه‌ای ساخته می‌شود، فهرست مدارکش نباید از صفر
   دستی پر شود: همه‌ی مدارک آماده‌ای که هنوز در هیچ ترانسمیتالی (پیش‌نویس
   یا ارسال‌شده) با همان ویرایش نیستند، خودکار در جدول «فهرست مدارک»
   می‌نشینند.

   · دیسیپلین ترانسمیتال («دیسیپلین (در شماره)») فهرست را محدود می‌کند:
     عمومی = همه‌ی دیسیپلین‌ها؛ هر دیسیپلین دیگر = فقط مدارک همان.
     ردیف‌هایی که خودکار آمده‌اند با عوض شدن دیسیپلین جابه‌جا می‌شوند؛
     ردیفی که کاربر دستی افزوده دست نمی‌خورد.
   · «هدف ارسال» فرم روی ردیف‌هایی که هدف جدا نگرفته‌اند می‌نشیند.
   · در ویرایشگر، کادری بالای جدول می‌گوید چند مدرک آماده هنوز در این
     ترانسمیتال نیست (با دکمه‌ی افزودن)، کدام در ترانسمیتال دیگری است،
     کدام در گزارش منتظر تأیید است، و کدام ردیف جدول در گزارش‌ها هنوز
     آماده‌ی ارسال ثبت نشده.

   «آماده‌ی ارسال» فقط از گزارش‌های روزانه‌ی تأییدشده می‌آید — همان جایی
   که پیشرفت مدارک از آن حساب می‌شود — و برای مدارک تحویل و QC، مرحله‌ی
   پیش از «ارسال به کارفرما». ویرایش مدرک همان است که در گزارش ثبت شده.
   ==================================================================== */
(function () {
  'use strict';

  var DOCS = 'docs';
  var on = function () { try { return !!(S.P && S.P.mdr && S.P.mdr.length && drOn() && S.dr && S.dr.loaded); } catch (e) { return false; } };
  var sameRev = function (a, b) { try { return dcxSameRev(a, b); } catch (e) { return String(a || '') === String(b || ''); } };

  /* مرحله‌ای که یعنی «آماده‌ی ارسال» در نردبان همان مدرک */
  function readyKey(P, d) {
    var set = (P.dr && P.dr[drDocSet(d)]) || [];
    if (set.some(function (s) { return s.k === 'rcv'; })) return 'rcv';
    var i = set.findIndex(function (s) { return s.k === 'sub'; });
    return i > 0 ? set[i - 1].k : '';
  }
  function revOf(d) { var s = S.dr.docSt.get(d.id); return String((s && s.rev) || d.rev || '00'); }

  /* ترانسمیتالی (به‌جز لغوشده‌ها و فرم جاری) که همین مدرک با همین ویرایش را دارد */
  function inTr(P, id, rev, skip) {
    var hit = null;
    S.fm.forms.forEach(function (f) {
      if (hit || f.pid !== P.id || f.tp !== 'tr' || f.cx || (skip && f.id === skip)) return;
      if (fmRowsOf(f, DOCS).some(function (r) { return r.doc === id && sameRev(r.rev, rev); })) hit = f;
    });
    return hit;
  }
  var dcOk = function (f, d) { return !f.dc || f.dc === 'GN' || d.dc === f.dc; };
  var byNo = function (a, b) { return (a.d.dc || '').localeCompare(b.d.dc || '') || String(a.d.no || '').localeCompare(String(b.d.no || '')); };

  /* مدارک آماده: آزاد / در ترانسمیتال دیگر */
  function ready(P, f) {
    var out = { free: [], other: [] };
    (P.mdr || []).forEach(function (d) {
      var s = S.dr.docSt.get(d.id), k = readyKey(P, d);
      if (!s || !k || s.stg !== k || !dcOk(f, d)) return;
      var rev = revOf(d), t = inTr(P, d.id, rev, f.id);
      (t ? out.other : out.free).push({ d: d, rev: rev, f: t });
    });
    out.free.sort(byNo); out.other.sort(byNo);
    return out;
  }
  /* در گزارش‌های فرستاده‌شده‌ای که هنوز تأیید نشده‌اند «آماده‌ی ارسال» زده شده */
  function pending(P, f) {
    var seen = {}, out = [];
    try {
      drRepsOf(P.id).forEach(function (r) {
        if (r.st !== 'sent' || drStatus(r).st !== 'sent') return;
        (r.dk || []).forEach(function (e) {
          var d = drDocOf(e.d); if (!d || seen[d.id] || !dcOk(f, d)) return;
          var s = S.dr.docSt.get(d.id), k = readyKey(P, d);
          if (e.stg === k && !(s && s.stg === k)) { seen[d.id] = 1; out.push(d); }
        });
      });
    } catch (e) { }
    return out;
  }

  /* افزودن مدارک آماده به فرم؛ تعداد افزوده‌ها را برمی‌گرداند */
  function fill(f) {
    var P = S.P, R = ready(P, f), pur = (f.f || {}).pur || '', n = 0;
    f.r = f.r || {}; f.r[DOCS] = (f.r[DOCS] || []).filter(function (r) { return r.doc || Object.keys(r).some(function (k) { return k !== 'au' && r[k] !== '' && r[k] != null; }); });
    R.free.forEach(function (x) {
      if (f.r[DOCS].some(function (r) { return r.doc === x.d.id; })) return;
      f.r[DOCS].push({ doc: x.d.id, rev: x.rev, pg: '', cp: 1, pur: pur, au: 1 }); n++;
    });
    return n;
  }
  var cnt = function (f) { return ((f.r || {})[DOCS] || []).filter(function (r) { return r.doc; }).length; };
  var nf = function (n) { return dg(n) + ' مدرک'; };

  /* ---------- ترانسمیتال تازه: فهرست از گزارش‌ها ---------- */
  var _new = ACT['fm.new'];
  if (typeof _new === 'function') ACT['fm.new'] = function (el) {
    var r = _new.apply(this, arguments);
    if (!(el && el.dataset && el.dataset.tp === 'tr')) return r;
    var E0 = S.fmE;
    /* یک لحظه بعد: اگر کسی (مثلاً «ترانسمیتال برای همین مدرک») فهرست را خودش پر کرده، دست نزن */
    setTimeout(function () {
      try {
        var E = S.fmE; if (E !== E0 || !E || !E.isNew || E.ro || E.f.tp !== 'tr' || cnt(E.f)) return;
        if (!on()) return;
        var n = fill(E.f); if (!n) return;
        E.dirty = true; render();
        toast(nf(n) + ' آماده‌ی ارسال از گزارش‌های روزانه در فهرست نشست؛ با انتخاب دیسیپلین، فقط مدارک همان دیسیپلین می‌ماند', 'ok');
      } catch (e) { try { errLog(e, 'trd.new'); } catch (x) { } }
    }, 0);
    return r;
  };

  /* دیسیپلین عوض شد: ردیف‌های خودکار با دیسیپلین جدید هم‌راستا می‌شوند */
  var _dc = CHG['fm.dc'];
  if (typeof _dc === 'function') CHG['fm.dc'] = function (el) {
    var r = _dc.apply(this, arguments);
    try {
      var E = S.fmE; if (!E || E.ro || !E.f || E.f.tp !== 'tr' || !on()) return r;
      var f = E.f, before = cnt(f);
      f.r = f.r || {};
      f.r[DOCS] = (f.r[DOCS] || []).filter(function (x) { if (!x.au) return true; var d = drDocOf(x.doc); return !d || dcOk(f, d); });
      var removed = before - cnt(f), added = fill(f);
      if (removed || added) { E.dirty = true; render(); toast('فهرست با دیسیپلین ' + drDiscName(f.dc) + ' هم‌راستا شد' + (removed ? '؛ ' + nf(removed) + ' برداشته شد' : '') + (added ? '؛ ' + nf(added) + ' افزوده شد' : ''), 'ok'); }
    } catch (e) { try { errLog(e, 'trd.dc'); } catch (x) { } }
    return r;
  };

  /* «هدف ارسال» فرم روی ردیف‌هایی که هدف جدا نگرفته‌اند */
  var _ff = CHG['fm.f'];
  if (typeof _ff === 'function') CHG['fm.f'] = function (el) {
    var E = S.fmE, was = E && E.f && E.f.tp === 'tr' && el.dataset.f === 'pur' ? ((E.f.f || {}).pur || '') : null;
    var r = _ff.apply(this, arguments);
    try {
      if (was !== null && E === S.fmE && !E.ro) {
        var v = (E.f.f || {}).pur || '', n = 0;
        ((E.f.r || {})[DOCS] || []).forEach(function (x) { if (!x.pur || x.pur === was) { if (x.pur !== v) n++; x.pur = v; } });
        if (n) { E.dirty = true; render(); }
      }
    } catch (e) { try { errLog(e, 'trd.pur'); } catch (x) { } }
    return r;
  };

  ACT['fm.trfill'] = function () {
    var E = S.fmE; if (!E || E.ro || !E.f || E.f.tp !== 'tr') return;
    if (!on()) return toast('گزارش‌های روزانه هنوز بارگذاری نشده‌اند', 'bad');
    var n = fill(E.f);
    if (!n) return toast('مدرک آماده‌ی تازه‌ای برای افزودن نیست');
    E.dirty = true; render(); toast(nf(n) + ' افزوده شد؛ پیش‌نویس را ذخیره کنید', 'ok');
  };

  /* ---------- کادر بالای جدول مدارک ---------- */
  function box(E) {
    var f = E.f, P = S.P;
    if (!on()) return '<div class="banner mb12 trd">' + ic('file', 18) + '<div class="xs">گزارش‌های روزانه در حال بارگذاری‌اند؛ پس از آن مدارک آماده‌ی ارسال اینجا پیشنهاد می‌شوند.</div></div>';
    var R = ready(P, f), rows = ((f.r || {})[DOCS] || []).filter(function (x) { return x.doc; }), have = {};
    rows.forEach(function (x) { have[x.doc] = 1; });
    var miss = R.free.filter(function (x) { return !have[x.d.id]; }), inThis = R.free.length - miss.length;
    var other = R.other.filter(function (x) { return !have[x.d.id]; }), pend = pending(P, f).filter(function (d) { return !have[d.id]; });
    var notReady = rows.map(function (x) { return drDocOf(x.doc); }).filter(function (d) { if (!d) return false; var s = S.dr.docSt.get(d.id); return !(s && s.stg === readyKey(P, d)); });
    var dcN = f.dc && f.dc !== 'GN' ? ' دیسیپلین ' + drDiscName(f.dc) : '';
    var per = {}; R.free.forEach(function (x) { per[x.d.dc || 'GN'] = (per[x.d.dc || 'GN'] || 0) + 1; });
    var perTxt = Object.keys(per).length > 1 ? ' (' + Object.keys(per).map(function (k) { return esc(drDiscName(k)) + ' ' + dg(per[k]); }).join('، ') + ')' : '';
    var list = function (L, fn) { return L.slice(0, 8).map(fn).join('، ') + (L.length > 8 ? ' و ' + dg(L.length - 8) + ' مدرک دیگر' : ''); };
    var h = '<div class="sheet mb12 trd" style="border-top-color:var(--brand)"><div class="sh"><h3>مدارک آماده‌ی ارسال از گزارش‌های روزانه</h3>'
      + (miss.length ? '<button class="btn sm pri" data-act="fm.trfill">' + ic('plus', 13) + ' افزودن ' + nf(miss.length) + '</button>' : '') + '</div><div class="sb">';
    h += '<p class="trd-l">' + (R.free.length
      ? '<b>' + nf(R.free.length) + '</b>' + dcN + perTxt + ' در گزارش‌های تأییدشده «آماده‌ی ارسال» است و هنوز با ترانسمیتالی نرفته؛ '
        + (miss.length ? (inThis ? dg(inThis) + ' تا در همین فهرست است و <b>' + nf(miss.length) + '</b> هنوز نه.' : '<b>هیچ‌کدام</b> هنوز در این فهرست نیست.') : 'همه در همین فهرست‌اند.')
      : 'مدرکی' + dcN + ' نیست که در گزارش‌های تأییدشده «آماده‌ی ارسال» ثبت شده و هنوز با ترانسمیتالی نرفته باشد.') + '</p>';
    if (other.length) h += '<p class="trd-l mut">' + nf(other.length) + ' آماده در ترانسمیتال دیگری است: ' + list(other, function (x) { return esc(x.d.no) + ' ← ' + esc(x.f.no || 'پیش‌نویس ' + drName(x.f.by)); }) + '</p>';
    if (pend.length) h += '<p class="trd-l mut">' + nf(pend.length) + ' در گزارش‌هایی «آماده‌ی ارسال» زده شده که هنوز تأیید نشده‌اند؛ پس از تأیید گزارش اینجا می‌آیند: ' + list(pend, function (d) { return esc(d.no); }) + '</p>';
    if (notReady.length) h += '<p class="trd-l warnc">' + ic('warn', 13) + ' ' + nf(notReady.length) + ' از ردیف‌های این ترانسمیتال در گزارش‌های تأییدشده هنوز «آماده‌ی ارسال» نیست: ' + list(notReady, function (d) { return esc(d.no); }) + '</p>';
    h += '<p class="hint" style="margin:6px 0 0">با انتخاب «دیسیپلین (در شماره)»، فهرست فقط مدارک همان دیسیپلین می‌شود؛ «عمومی» یعنی همه. ردیفی که دستی افزوده‌اید دست نمی‌خورد. «هدف ارسال» بالای فرم روی ردیف‌ها می‌نشیند.</p>';
    return h + '</div></div>';
  }

  var _ed = window.fmEditor;
  if (typeof _ed === 'function') window.fmEditor = function () {
    var h = _ed.apply(this, arguments);
    try {
      var E = S.fmE; if (!E || !E.f || E.f.tp !== 'tr' || E.ro) return h;
      var at = h.indexOf('<h3>فهرست مدارک</h3>'); if (at < 0) return h;
      var s = h.lastIndexOf('<div class="sheet mb12">', at); if (s < 0) return h;
      return h.slice(0, s) + box(E) + h.slice(s);
    } catch (e) { try { errLog(e, 'trd.ed'); } catch (x) { } return h; }
  };

  window.TRD = { ready: ready, pending: pending, fill: fill, readyKey: readyKey };

  var css = document.createElement('style');
  css.textContent = '.trd .trd-l{margin:0 0 4px;font-size:13px;line-height:1.8}.trd .trd-l.mut{color:var(--ink3)}.trd .warnc{color:var(--warn)}';
  document.head.appendChild(css);
})();

