
/* ====================================================================
   گزارش روزانه‌ی تازه با فرم خالی
   --------------------------------------------------------------------
   تا امروز گزارش تازه‌ی هر واحد، اکیپ‌ها، نفرات، ماشین‌آلات و ردیف‌های
   کار (بدون مقدار) را از آخرین گزارش همان واحد کپی می‌کرد. نتیجه این بود
   که گزارش تازه شبیه گزارش قبلی باز می‌شد و کاربر خیال می‌کرد برنامه
   گزارش قبلی را آورده است؛ ردیف‌هایی هم که آن روز کار نکرده بودند اگر
   پاک نمی‌شدند، در گزارش می‌ماندند.

   از این پس گزارش تازه خالی باز می‌شود. اگر کار و اکیپ امروز مثل گزارش
   قبلی است، یک دکمه همان کپی را — فقط به خواست کاربر — انجام می‌دهد.
   گزارش‌های دفتر (لیست حضور کارکنان) و گزارش‌هایی که برنامه خودش می‌سازد
   (مثل ثبت ارسال ترانسمیتال) هم دیگر چیزی از گزارش قبلی برنمی‌دارند.
   ==================================================================== */
(function () {
  'use strict';
  var nd0 = window.drNewDoc;
  if (typeof nd0 !== 'function') return;

  window.drNewDoc = function (u, date) {
    var r = nd0.apply(this, arguments);
    try {
      if (r && r._cp) { r.wk = []; r.ind = []; r.ix = []; r.eq = []; r.nm = {}; delete r._cp; }
    } catch (e) { }
    return r;
  };

  /* آخرین گزارش همین کاربر برای همین واحد، پیش از این تاریخ — همان قاعده‌ی کپی قبلی */
  function prevOf(r) {
    try {
      return drRepsOf(S.P.id).filter(function (x) { return x.u === r.u && drIsMe(x.by) && x.date < r.date && x.k !== r.k; })
        .sort(function (a, b) { return a.date < b.date ? 1 : -1; })[0] || null;
    } catch (e) { return null; }
  }
  var hasRows = function (r) { return (r.wk || []).length || (r.ind || []).length || (r.eq || []).length || (r.ix || []).length; };

  var _ed = window.drEditor;
  if (typeof _ed === 'function') window.drEditor = function () {
    var h = _ed.apply(this, arguments);
    try {
      var E = S.drE, r = E && E.doc;
      if (!E || !E.isNew || E.ro || !r || r.ph === 'O' || hasRows(r)) return h;
      var p = prevOf(r); if (!p || !((p.wk || []).length || (p.ind || []).length || (p.eq || []).length)) return h;
      var b = '<div class="banner mb12" data-drcp="1">' + ic('users', 18) + '<div style="flex:1">فرم خالی است. اگر کار و اکیپ امروز مثل گزارش ' + esc(fmtD(iso2dn(p.date))) + ' است، می‌توانید اکیپ‌ها، نفرات، ماشین‌آلات و کارهای آن گزارش را (بدون مقدار) کپی کنید و فقط مقدارهای امروز را بنویسید.</div>'
        + '<button class="btn sm" data-act="dr.cpprev" style="flex:none">کپی از گزارش ' + esc(fmtD(iso2dn(p.date))) + '</button></div>';
      var at = h.indexOf('<div class="banner'); if (at < 0) return b + h;
      return h.slice(0, at) + b + h.slice(at);
    } catch (e) { try { errLog(e, 'drnew'); } catch (x) { } return h; }
  };

  ACT['dr.cpprev'] = function () {
    var E = S.drE; if (!E || E.ro || !E.isNew) return;
    var r = E.doc, c = nd0(r.u, r.date);
    if (!c || !c._cp) return toast('گزارش قبلی برای کپی پیدا نشد', 'bad');
    if (r.ph === 'C') r.wk = (r.wk || []).concat(c.wk || []);
    r.ind = (r.ind || []).concat(c.ind || []); r.ix = (r.ix || []).concat(c.ix || []); r.eq = (r.eq || []).concat(c.eq || []);
    r.nm = Object.assign({}, c.nm || {}, r.nm || {});
    E.dirty = true; render();
    toast('از گزارش ' + fmtD(iso2dn(c._cp)) + ' کپی شد؛ مقدار کار امروز را بنویسید و ردیف‌هایی را که امروز نبوده‌اند حذف کنید', 'ok');
  };
})();

