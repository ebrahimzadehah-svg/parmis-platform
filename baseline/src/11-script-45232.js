
/* ====================================================================
   حاشیه‌های گزارش روزانه — یک لایه‌ی ذخیره برای الحاقیه، گواهی کارفرما
   و پیگیری مغایرت‌ها
   --------------------------------------------------------------------
   قاعده‌ی سرور: هر کاربر فقط در فضای خودش (u/<خودش>/…) می‌نویسد؛ نوشتن
   روی فضای کاربر دیگر فقط برای مالک سامانه مجاز است. تأییدها هم به همین
   دلیل سند جداگانه در فضای تأییدکننده‌اند.

   drSaveDoc همیشه زیر نام کاربر فعلی ذخیره می‌کند و نویسنده را هم به او
   تغییر می‌دهد. پس اگر کسی جز نویسنده‌ی گزارش — مدیر یا کنترل پروژه —
   روی گزارش می‌نوشت، یک کپی از گزارش زیر نام خودش ساخته می‌شد، با
   نویسنده‌ی عوض‌شده و بدون تأیید، و گزارش اصلی بی‌تغییر می‌ماند.

   از این پس هر کس در جای خودش می‌نویسد:
     · نویسنده‌ی گزارش → روی گزارش خودش (r.add و r.cl)
     · هر کس دیگر     → روی سند مشترک پروژه (P.drx[نویسنده|کلید])
   و هنگام خواندن، این دو یکی می‌شوند: هر رکورد شناسه دارد، آخرین ویرایش
   برنده است، و حذف یک «سنگ قبر» با زمان است تا حذفِ یک طرف رکوردِ طرف
   دیگر را هم ببرد. هر فیلد سرستون زمان خودش را دارد.

   عکس‌ها در فضای کسی می‌مانند که بارگذاری‌شان کرده (u/<بارگذار>/img)،
   و هر رکورد نام بارگذار را نگه می‌دارد تا از همان‌جا خوانده شوند.

   محتوای گزارش، rev و وضعیت تأییدش هیچ‌جا دست نمی‌خورد.
   ==================================================================== */
(function () {
  'use strict';

  var HDR = ['st', 'sd', 'sn', 'ad', 'ab', 'an'];
  var KEY = function (r) { return r.by + '|' + r.k; };
  var now = function () { return Date.now(); };
  var me = function () { return S.db.uid; };
  var clone = function (x) { return x == null ? x : JSON.parse(JSON.stringify(x)); };
  var soft = function () { try { drSoftRender(); } catch (e) { render(); } };

  /* گزارش در فضای همین کاربر ذخیره شده؛ فقط در این حالت drSaveDoc روی همان سند می‌نویسد */
  function own(r) { return !!r && !!S.db.uid && r.by === S.db.uid; }
  function author(r) { try { return !!r && drIsMe(r.by); } catch (e) { return false; } }

  /* ---------- یکسان‌سازی رکوردها (قدیمی‌ها شناسه‌ی بارگذار و زمان نداشتند) ---------- */
  function nAdd(a, au) { a = clone(a); return Object.assign(a, { up: a.up || a.by || au, cb: a.cb || a.by || au, c0: a.c0 || a.at || 0, w: a.w || a.by || au }); }
  function nCh(c, au, t0) { c = clone(c); if (c.at == null) c.at = t0; return Object.assign(c, { cb: c.cb || c.by || au, c0: c.c0 || c.at || t0, w: c.w || c.by || au }); }
  function nFile(f, au, t0) { if (typeof f === 'string') return { id: f, up: au, cb: au, c0: t0, at: t0, w: au }; f = clone(f); return Object.assign(f, { up: f.up || f.by || au, cb: f.cb || f.by || au, c0: f.c0 || f.at || t0 }); }

  function srcReport(r) {
    var cl = r.cl || {}, t0 = +cl.upd || 0, hdr = {}, ht = {};
    HDR.forEach(function (f) {
      var tt = cl.t && cl.t[f];
      if (tt) { hdr[f] = cl[f] == null ? '' : cl[f]; ht[f] = +tt; }
      else if (cl[f] != null && cl[f] !== '') { hdr[f] = cl[f]; ht[f] = t0; }
    });
    return {
      add: (r.add || []).map(function (a) { return nAdd(a, r.by); }),
      ch: (cl.ch || []).map(function (c) { return nCh(c, r.by, t0); }),
      file: (cl.file || []).map(function (f) { return nFile(f, r.by, t0); }),
      hdr: hdr, ht: ht
    };
  }
  function proj(r) { var P = S.P; return P && r && r.pid === P.id ? P : null; }
  function srcProject(r) {
    var P = proj(r), x = P && P.drx && P.drx[KEY(r)];
    if (!x) return { add: [], ch: [], file: [], hdr: {}, ht: {} };
    var cl = x.cl || {}, hdr = {}, ht = {};
    HDR.forEach(function (f) { var tt = cl.t && cl.t[f]; if (tt) { hdr[f] = cl[f] == null ? '' : cl[f]; ht[f] = +tt; } });
    return {
      add: (x.add || []).map(function (a) { return nAdd(a, ''); }),
      ch: (x.ch || []).map(function (c) { return nCh(c, '', 0); }),
      file: (x.file || []).map(function (f) { return nFile(f, '', 0); }),
      hdr: hdr, ht: ht
    };
  }

  /* آخرین ویرایش هر شناسه برنده است (در تساوی، سند پروژه)؛ سنگ قبر یعنی حذف */
  function lww(lists) {
    var m = {}, order = [];
    lists.forEach(function (L) {
      (L || []).forEach(function (x) {
        if (!x || !x.id) return;
        var p = m[x.id];
        if (!p) order.push(x.id);
        if (!p || (+x.at || 0) >= (+p.at || 0)) m[x.id] = p && !x.c0 ? Object.assign(x, { c0: p.c0 }) : x;
      });
    });
    return order.map(function (k) { return m[k]; }).filter(function (x) { return !x.del; })
      .sort(function (a, b) { return (a.c0 || 0) - (b.c0 || 0); });
  }

  function has(r) {
    if (!r) return false;
    if ((r.add && r.add.length) || r.cl) return true;
    var P = proj(r); return !!(P && P.drx && P.drx[KEY(r)]);
  }

  /* ---------- نمای یکی‌شده‌ی یک گزارش ---------- */
  var EMPTY = function () { var h = {}; HDR.forEach(function (f) { h[f] = ''; }); return { hdr: h, add: [], ch: [], file: [] }; };
  function view(r) {
    if (!has(r)) return EMPTY();
    var A = srcReport(r), B = srcProject(r), hdr = {};
    HDR.forEach(function (f) {
      var ta = A.ht[f], tb = B.ht[f];
      if (ta === undefined && tb === undefined) hdr[f] = '';
      else if (tb === undefined || (ta !== undefined && ta > tb)) hdr[f] = A.hdr[f];
      else hdr[f] = B.hdr[f];
    });
    return { hdr: hdr, add: lww([A.add, B.add]), ch: lww([A.ch, B.ch]), file: lww([A.file, B.file]) };
  }

  /* همه‌ی گزارش‌های پروژه که حاشیه دارند، با نمای یکی‌شده */
  function list(P) {
    var out = [];
    try { drRepsOf(P.id).forEach(function (r) { if (has(r)) out.push({ r: r, v: view(r) }); }); } catch (e) { }
    return out;
  }

  /* ---------- مجوز ---------- */
  function canEdit(r) {
    if (!r || r.st !== 'sent') return false;           /* پیش‌نویس هنوز در خودِ ویرایشگر ویرایش می‌شود */
    try { if (!drOn()) return false; } catch (e) { return false; }
    if (own(r)) return true;                           /* نویسنده، حتی اگر در پروژه فقط خواندنی باشد */
    try { return !!S.me.pw && !isRO() && !!proj(r) && (drAdmin() || myPerm().all || canView('clm')); } catch (e) { return false; }
  }

  /* ---------- نوشتن، هر کس در جای خودش؛ پشت سر هم تا هیچ ویرایشی روی دیگری ننشیند ---------- */
  function upsert(L, rec) { var i = L.findIndex(function (x) { return x && (x.id || x) === rec.id; }); if (i < 0) L.push(rec); else L[i] = rec; }
  function prepReport(doc) {
    doc.add = doc.add || []; doc.cl = doc.cl || {};
    var t0 = +doc.cl.upd || 0;
    doc.cl.ch = doc.cl.ch || [];
    doc.cl.file = (doc.cl.file || []).map(function (f) { return typeof f === 'string' ? { id: f, up: doc.by, cb: doc.by, c0: t0, at: t0, w: doc.by } : f; });
    doc.cl.t = doc.cl.t || {};
    /* سرستون قدیمی بدون زمانِ فیلد: زمان همان ذخیره‌ی قبلی تا با ویرایش‌های بعدی درست مقایسه شود */
    HDR.forEach(function (f) { if (doc.cl[f] != null && doc.cl[f] !== '' && !doc.cl.t[f]) doc.cl.t[f] = t0; });
    delete doc.cl.by;
    return { add: doc.add, ch: doc.cl.ch, file: doc.cl.file, cl: doc.cl, t: doc.cl.t };
  }

  var Q = Promise.resolve();
  function save(r, fn) { var job = Q.then(function () { return run(r, fn); }); Q = job.catch(function () { }); return job; }
  async function run(r, fn) {
    var key = KEY(r);
    if (own(r)) {
      var base = S.dr.reps.get(key) || r, doc = clone(base);
      fn(prepReport(doc));
      doc.cl.upd = now();
      var b = await drSaveDoc(doc);                    /* فضای خود نویسنده؛ rev و وضعیت دست نمی‌خورند */
      var E = S.drE;
      if (E && E.key === key && E.doc) { E.doc.add = clone(b.add || []); E.doc.cl = clone(b.cl || {}); }
      try { recompute(); } catch (e) { }
    } else {
      var P = proj(r); if (!P) throw new Error('پروژه‌ی این گزارش باز نیست');
      if (!S.me.pw) throw { code: 'not_writer' };
      P.drx = P.drx || {};
      var x = P.drx[key] = P.drx[key] || {};
      x.add = x.add || []; x.ch = x.ch || []; x.file = x.file || []; x.cl = x.cl || {}; x.cl.t = x.cl.t || {};
      fn({ add: x.add, ch: x.ch, file: x.file, cl: x.cl, t: x.cl.t });
      x.at = now();
      commit({ quiet: true });                         /* شامل recompute */
    }
    soft();
  }

  function stamp(rec) { rec = clone(rec); rec.at = now(); rec.w = me(); if (!rec.c0) rec.c0 = rec.at; if (!rec.cb) rec.cb = me(); return rec; }
  function put(r, kind, rec) { rec = stamp(rec); return save(r, function (s) { upsert(s[kind], rec); }).then(function () { return rec; }); }
  function del(r, kind, id) { var t = now(); return save(r, function (s) { upsert(s[kind], { id: id, del: 1, at: t, w: me() }); }); }
  function hdr(r, f, v) { var t = now(); return save(r, function (s) { s.cl[f] = v; s.t[f] = t; }); }
  function fresh(prefix, extra) { var t = now(); return Object.assign({ id: (prefix || 'x') + uid(), c0: t, cb: me(), at: t, w: me() }, extra || {}); }

  /* پیغام خطای ذخیره */
  function err(e) {
    if (e && e.code === 'too_big') return toast('حجم گزارش از حد مجاز بیشتر می‌شود؛ متن کوتاه‌تر یا عکس کمتر بگذارید', 'bad');
    if (e && e.code === 'not_writer') return toast('برای ثبت روی گزارش دیگران باید اجازه‌ی ویرایش پروژه را داشته باشید', 'bad');
    try { drErr(e); } catch (x) { toast('ذخیره انجام نشد', 'bad'); }
  }

  /* ---------- عکس‌ها، از فضای بارگذار ---------- */
  var MISS = {};
  function img(up, id) {
    if (!up || !id) return '';
    var k = up + '|' + id, s = S.dr.img.get(k);
    if (!s && !MISS[k] && typeof drImgGet === 'function') drImgGet(up, id).then(function (v) { if (v) soft(); else MISS[k] = 1; });
    return s || '';
  }
  async function upload(file, r) {
    var d = await drCompress(file); if (!d) return null;
    var id = 'i' + Date.now().toString(36) + uid().slice(0, 4);
    await drWrite('u/' + me() + '/img/' + id, { id: id, pid: r.pid, k: r.k, au: r.by, d: d, at: now() });
    S.dr.img.set(me() + '|' + id, d);
    return id;
  }
  async function unload(up, id) { if (up !== me()) return; try { await drDelete('u/' + me() + '/img/' + id); } catch (e) { } }

  /* چاپ پیش از ساختن HTML عکس‌ها را بارگذاری می‌کند؛ عکس‌های حاشیه هم باید بیایند */
  var _if = window.drImgsFor;
  if (typeof _if === 'function') {
    window.drImgsFor = async function (lst) {
      await _if.apply(this, arguments);
      var jobs = [];
      (lst || []).forEach(function (r) {
        try {
          var v = view(r);
          v.add.forEach(function (a) { (a.img || []).forEach(function (id) { if (a.up && !S.dr.img.get(a.up + '|' + id)) jobs.push(drImgGet(a.up, id)); }); });
          v.file.forEach(function (f) { if (f.up && !S.dr.img.get(f.up + '|' + f.id)) jobs.push(drImgGet(f.up, f.id)); });
        } catch (e) { }
      });
      await Promise.all(jobs);
    };
  }

  window.DRX = { HDR: HDR, key: KEY, own: own, author: author, has: has, view: view, list: list, canEdit: canEdit,
    put: put, del: del, hdr: hdr, fresh: fresh, err: err, img: img, upload: upload, unload: unload, clone: clone, soft: soft };
})();

