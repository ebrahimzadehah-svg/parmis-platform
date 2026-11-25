
/* ====================================================================
   الحاقیه‌ی گزارش روزانه
   --------------------------------------------------------------------
   گزارشی که تأیید شده قفل می‌ماند و این درست است: ارزش گزارش روزانه در
   لایحه‌ی تأخیرات از این می‌آید که سند هم‌زمان است. ولی «قفل» با «نشود
   مدرک اضافه کرد» یکی نیست. عکسی که همان روز گرفته شده و سه روز بعد از
   دوربین خالی می‌شود، واقعیت آن روز را عوض نمی‌کند؛ فقط بهتر مستندش
   می‌کند.

   پس الحاقیه نه ویرایش می‌خورد و نه تأیید قبلی را باطل می‌کند. محتوای
   تأییدشده دست‌نخورده می‌ماند و الحاقیه با تاریخ و نام خودش زیرش
   می‌نشیند — در صفحه و در چاپ.

   اصلاح محتوا (عدد، مقدار، درصد) راه خودش را دارد: تأییدکننده تأیید را
   پس می‌گیرد، گزارش ویرایش می‌خورد و دوباره برای تأیید می‌رود. آن مسیر
   از قبل در برنامه هست و این ماژول دستش نمی‌زند.

   ذخیره از لایه‌ی parmis-dr-store.js می‌گذرد: نویسنده‌ی گزارش روی گزارش
   خودش می‌نویسد و هر کس دیگر روی سند مشترک پروژه؛ عکس‌ها در فضای
   بارگذارکننده می‌مانند.
   ==================================================================== */
(function () {
  'use strict';
  if (!window.DRX) return;
  var X = window.DRX;

  var MAX_IMG = 4;                     /* عکس در هر الحاقیه */
  var MAX_ADD = 20;                    /* الحاقیه در هر گزارش */

  /* گزارشی که الحاقیه رویش نوشته می‌شود: نسخه‌ی ذخیره‌شده، نه نسخه‌ی در حال ویرایش */
  function cur() { var E = S.drE; return E ? (S.dr.reps.get(E.key) || E.doc) : null; }
  function st() { S.dra = S.dra || { open: 0, note: '', img: [], busy: 0, key: '' }; return S.dra; }

  /* شناسه‌ی عکس‌هایی که به الحاقیه‌ها تعلق دارند (نسخه‌های قبلی آن‌ها را در r.img هم می‌گذاشتند) */
  function addImgIds(v) { var s = {}; v.add.forEach(function (a) { (a.img || []).forEach(function (id) { s[id] = 1; }); }); return s; }

  /* ---------- نمایش در ویرایشگر ---------- */
  function panel(r) {
    var D = st(), v = X.view(r), A = v.add, ed = X.canEdit(r);
    if (D.open && D.key !== X.key(r)) { D.open = 0; D.note = ''; D.img = []; }
    var rows = A.map(function (a, k) {
      var im = (a.img || []).map(function (id) {
        var s = X.img(a.up, id);
        return '<figure>' + (s ? '<img src="' + s + '" alt="عکس الحاقیه" data-act="dr.imgview" data-key="' + esc(a.up + '|' + id) + '" style="cursor:zoom-in">' : '<span class="xs mut">در حال بارگذاری…</span>') + '</figure>';
      }).join('');
      return '<div class="dra-item">'
        + '<div class="dra-h"><b>الحاقیه ' + dg(k + 1) + '</b>'
        + '<span class="xs mut">افزوده‌شده در ' + esc(fmtD(iso2dn(a.date))) + ' — ' + esc(drName(a.cb)) + '</span>'
        + (ed ? '<button class="btn sm danger" data-act="dr.ad.del" data-id="' + esc(a.id) + '">حذف</button>' : '')
        + '</div>'
        + (a.note ? '<p class="dra-n">' + esc(a.note).replace(/\n/g, '<br>') + '</p>' : '')
        + (im ? '<div class="dr-imgs">' + im + '</div>' : '')
        + '</div>';
    }).join('');

    var composer = '';
    if (D.open && ed) {
      var pend = D.img.map(function (id) {
        var s = S.dr.img.get(S.db.uid + '|' + id) || '';
        return '<figure>' + (s ? '<img src="' + s + '" alt="">' : '') + '<button class="x" data-act="dr.ad.imgdel" data-id="' + esc(id) + '" title="حذف">×</button></figure>';
      }).join('');
      composer = '<div class="dra-new">'
        + '<textarea class="cell" rows="3" data-ch="dr.ad.note" placeholder="توضیح الحاقیه — چه چیزی و چرا اضافه می‌شود">' + esc(D.note) + '</textarea>'
        + (pend ? '<div class="dr-imgs mt8">' + pend + '</div>' : '')
        + '<div class="row gap4 mt8">'
        + (D.img.length < MAX_IMG ? '<button class="btn sm" data-act="dr.ad.img"' + (D.busy ? ' disabled' : '') + '>افزودن عکس</button>' : '')
        + '<button class="btn sm ok" data-act="dr.ad.save"' + (D.busy ? ' disabled' : '') + '>ثبت الحاقیه</button>'
        + '<button class="btn sm" data-act="dr.ad.cancel">انصراف</button>'
        + '<span class="xs mut">الحاقیه ویرایش نمی‌خورد و تأیید گزارش را باطل نمی‌کند.</span>'
        + '</div></div>';
    }

    return '<div class="sheet mb12 dra"><div class="sh"><h3>الحاقیه‌ها' + (A.length ? ' (' + dg(A.length) + ')' : '') + '</h3>'
      + (!D.open && ed && A.length < MAX_ADD ? '<button class="btn sm" data-act="dr.ad.new">افزودن الحاقیه</button>' : '')
      + '</div><div class="sb">'
      + (A.length ? rows : '<p class="xs mut">الحاقیه‌ای ثبت نشده. عکس یا توضیحی که بعداً لازم شد، بدون باطل‌کردن تأیید اینجا اضافه می‌شود.</p>')
      + composer + '</div></div>';
  }

  /* ---------- چاپ ---------- */
  var _repHtml = window.drRepHtml;
  if (typeof _repHtml === 'function') {
    window.drRepHtml = function (r, opts) {
      var v = X.view(r), mine = addImgIds(v), keep = r.img;
      /* عکس‌های الحاقیه در بخش عکس‌های خود گزارش تکرار نشوند */
      if (Array.isArray(keep) && Object.keys(mine).length) r.img = keep.filter(function (id) { return !mine[id]; });
      var h;
      try { h = _repHtml.call(this, r, opts); } finally { r.img = keep; }
      if (!v.add.length) return h;

      var sec = '<h2>الحاقیه‌ها</h2>' + v.add.map(function (a, k) {
        var im = (a.img || []).map(function (id) { return S.dr.img.get(a.up + '|' + id); }).filter(Boolean);
        return '<div class="dr-addp">'
          + '<p class="dr-addh"><b>الحاقیه ' + dg(k + 1) + '</b> — افزوده‌شده در ' + esc(fmtD(iso2dn(a.date), 'long')) + ' توسط ' + esc(drName(a.cb)) + '</p>'
          + (a.note ? '<p>' + esc(a.note).replace(/\n/g, '<br>') + '</p>' : '')
          + (im.length ? '<div class="dr-pimgs">' + im.map(function (s) { return '<img src="' + s + '" alt="">'; }).join('') + '</div>' : '')
          + '</div>';
      }).join('');

      var at = h.lastIndexOf('<div class="dr-sig">');
      return at < 0 ? h + sec : h.slice(0, at) + sec + h.slice(at);
    };
  }

  /* ---------- جا دادن در ویرایشگر ---------- */
  var _ed = window.drEditor;
  if (typeof _ed === 'function') {
    window.drEditor = function () {
      var h = _ed.apply(this, arguments);
      try {
        var E = S.drE; if (!E || E.isNew) return h;
        var r = cur(); if (!r || r.st !== 'sent' || E.doc.st !== 'sent') return h;
        return h + panel(r);
      } catch (e) { try { errLog(e, 'dra.ed'); } catch (x) { } return h; }
    };
  }

  /* ---------- اقدام‌ها ---------- */
  function guard() { var r = cur(); if (!r || !X.canEdit(r)) { toast('برای این گزارش نمی‌توانید الحاقیه ثبت کنید', 'bad'); return null; } return r; }

  ACT['dr.ad.new'] = function () { var r = guard(); if (!r) return; var D = st(); D.open = 1; D.note = ''; D.img = []; D.key = X.key(r); render(); };
  ACT['dr.ad.cancel'] = function () {
    var D = st(), ids = D.img.slice(); D.open = 0; D.note = ''; D.img = []; render();
    ids.forEach(function (id) { X.unload(S.db.uid, id); });      /* عکسی که به الحاقیه نرسید نماند */
  };
  CHG['dr.ad.note'] = function (el) { st().note = el.value; };

  ACT['dr.ad.img'] = function () {
    var D = st(), r = guard(); if (!r || D.busy) return;
    if (D.img.length >= MAX_IMG) return toast('حداکثر ' + dg(MAX_IMG) + ' عکس برای هر الحاقیه', 'bad');
    var ta = document.querySelector('[data-ch="dr.ad.note"]'); if (ta) D.note = ta.value;
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = async function () {
      var files = Array.from(inp.files || []).slice(0, MAX_IMG - D.img.length); inp.remove();
      if (!files.length) return;
      D.busy = 1; render();
      var n = 0;
      for (var i = 0; i < files.length; i++) {
        try {
          var id = await X.upload(files[i], r);
          if (!id) { toast('«' + esc(files[i].name) + '» بیش از حد بزرگ است', 'bad'); continue; }
          D.img.push(id); n++;
        } catch (e) { X.err(e); break; }
      }
      D.busy = 0;
      if (n) toast(dg(n) + ' عکس آماده شد', 'ok');
      render();
    };
    inp.click();
  };

  ACT['dr.ad.imgdel'] = function (el) {
    var D = st(), id = el.dataset.id;
    D.img = D.img.filter(function (x) { return x !== id; });
    render(); X.unload(S.db.uid, id);
  };

  ACT['dr.ad.save'] = async function () {
    var D = st(), r = guard(); if (!r || D.busy) return;
    /* اگر کاربر بدون خارج‌شدن از کادر دکمه را بزند، رویداد change هنوز نیامده */
    var ta = document.querySelector('[data-ch="dr.ad.note"]'); if (ta) D.note = ta.value;
    if (!D.note.trim() && !D.img.length) return toast('توضیح یا عکس لازم است', 'bad');
    if (X.view(r).add.length >= MAX_ADD) return toast('حداکثر ' + dg(MAX_ADD) + ' الحاقیه برای هر گزارش', 'bad');
    D.busy = 1; render();
    var a = X.fresh('a', { date: dn2iso(todayDn()), note: D.note.trim(), img: D.img.slice(), up: S.db.uid });
    try {
      await X.put(r, 'add', a);
      D.open = 0; D.note = ''; D.img = []; D.busy = 0;
      toast('الحاقیه ثبت شد', 'ok');
    } catch (e) { D.busy = 0; X.err(e); }
    render();
  };

  ACT['dr.ad.del'] = async function (el) {
    var r = guard(); if (!r) return;
    var id = el.dataset.id, a = X.view(r).add.find(function (x) { return x.id === id; }); if (!a) return;
    var others = (a.img || []).length && a.up !== S.db.uid;
    if (!(await confirmDlg('این الحاقیه حذف شود؟' + ((a.img || []).length ? (others ? ' عکس‌هایش را کس دیگری بارگذاری کرده و فقط از گزارش برداشته می‌شوند.' : ' عکس‌هایش هم پاک می‌شوند.') : ''), { ok: 'حذف الحاقیه', danger: true }))) return;
    try {
      await X.del(r, 'add', id);
      for (var i = 0; i < (a.img || []).length; i++) await X.unload(a.up, a.img[i]);
      toast('الحاقیه حذف شد', 'ok');
    } catch (e) { X.err(e); }
    render();
  };

  /* ---------- ظاهر ---------- */
  var css = document.createElement('style');
  css.textContent =
    '.dra-item{border-top:1px solid var(--bd);padding:10px 0}.dra-item:first-child{border-top:0;padding-top:0}' +
    '.dra-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dra-h .xs{margin-inline-start:auto}' +
    '.dra-n{margin:6px 0 0;white-space:pre-wrap}' +
    '.dra-new{border-top:1px dashed var(--bd);margin-top:10px;padding-top:10px}' +
    '@media print{.dr-addp{break-inside:avoid;margin-top:10px}.dr-addh{margin:0 0 4px;font-size:12px}}';
  document.head.appendChild(css);
})();

