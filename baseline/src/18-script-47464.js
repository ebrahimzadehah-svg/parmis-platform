
/* ====================================================================
   عکس فعالیت‌ها و بخش «تصاویر پیشرفت کار» در گزارش کارفرما
   --------------------------------------------------------------------
   · آلبوم: هر عکس به یک فعالیت برنامه اختصاص پیدا می‌کند. عکس یا تازه
     بارگذاری می‌شود، یا از عکس‌های گزارش‌های روزانه برداشته می‌شود (بدون
     کپی دوباره‌ی خود عکس؛ فقط اختصاص ثبت می‌شود).
   · ذخیره مثل دفتر توقفات: هر اختصاص یک سند کوچک در فضای همان کاربر
     (u/<uid>/frs با k = 'pho')، و عکس تازه مثل عکس گزارش روزانه فشرده
     در u/<uid>/img. پس برای همه‌ی کاربران پروژه کار می‌کند و مجوز کسی
     عوض نمی‌شود.
   · در گزارش کارفرما بخش «تصاویر پیشرفت کار» عکس‌های انتخاب‌شده را
     به تفکیک فعالیت نشان می‌دهد؛ زیرنویس هر عکس در همان گزارش قابل
     تغییر است. چاپ، پیش از باز کردن پنجره‌ی چاپ عکس‌ها را بار می‌کند.
   ==================================================================== */
(function () {
  'use strict';
  var X = window.CPR;
  if (!X || typeof drCompress !== 'function') return;

  var MAXR = 24;
  var safe = function (fn, d) { try { return fn(); } catch (e) { return d; } };
  var me = function () { return S.db && S.db.uid; };
  var canUp = function () { return safe(function () { return drOn() && !isRO() && !!me(); }, false); };
  var ik = function (up, img) { return up + '|' + img; };

  /* ---------- آلبوم ---------- */
  function album() {
    var P = S.P; if (!P || !S.fm || !S.fm.rsps) return [];
    var out = []; S.fm.rsps.forEach(function (x, key) { if (x.k === 'pho' && x.pid === P.id && x.t && x.img) out.push(Object.assign({ key: key }, x)); });
    return out;
  }
  var byNew = function (a, b) { return (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0); };
  function taskLbl(tid) {
    var i = safe(function () { return taskIndex(tid); }, -1);
    if (!(i >= 0) || !S.P.tasks[i]) return 'فعالیت حذف‌شده';
    return dg(S.R.C[i].wbs) + ' — ' + S.P.tasks[i].name;
  }

  /* ---------- بارگذاری عکس‌ها ---------- */
  var miss = new Set(), fly = new Set();
  var src = function (up, img) { return (S.dr.img && S.dr.img.get(ik(up, img))) || ''; };
  function load(list, cb) {
    var todo = [], seen = {};
    list.forEach(function (p) { var k = ik(p.up, p.img); if (seen[k] || src(p.up, p.img) || miss.has(k) || fly.has(k)) return; seen[k] = 1; todo.push(p); });
    if (!todo.length) return Promise.resolve(false);
    todo.forEach(function (p) { fly.add(ik(p.up, p.img)); });
    var i = 0, n = 0;
    return new Promise(function (res) {
      var next = function () {
        if (i >= todo.length) return; var p = todo[i++], k = ik(p.up, p.img);
        drImgGet(p.up, p.img).then(function (v) {
          fly.delete(k); if (!v) miss.add(k); n++;
          if (cb && (n % 6 === 0 || n === todo.length)) { try { cb(); } catch (e) { } }
          if (n === todo.length) res(true); else next();
        });
      };
      for (var c = 0; c < Math.min(4, todo.length); c++) next();
    });
  }
  var pic = function (up, img, alt, act) {
    var s = src(up, img), k = ik(up, img);
    return s ? '<img src="' + s + '" alt="' + esc(alt || 'عکس') + '"' + (act ? ' data-act="fm.cpr.phv" data-k="' + esc(k) + '" style="cursor:zoom-in"' : '') + '>'
      : '<div class="cpr-phph">' + (miss.has(k) ? 'عکس پیدا نشد' : 'در حال بارگذاری…') + '</div>';
  };
  ACT['fm.cpr.phv'] = function (el) { var s = S.dr.img.get(el.dataset.k); if (s) modal({ title: 'عکس', cls: 'wide', body: '<img src="' + s + '" alt="" style="width:100%;height:auto;border-radius:3px">' }); };

  /* عکس‌های گزارش‌های روزانه (تأییدشده یا فرستاده‌شده) در یک بازه */
  function drPhotos(d1, d2) {
    var out = [];
    safe(function () {
      drRepsOf(S.P.id).forEach(function (r) {
        if (!(r.img || []).length || r.date < d1 || r.date > d2) return;
        var st = drStatus(r).st; if (st !== 'ok' && st !== 'sent') return;
        r.img.forEach(function (id) { out.push({ up: r.by, img: id, date: r.date, u: r.u, rk: r.k, ok: st === 'ok' }); });
      });
    });
    return out.sort(function (a, b) { return b.date.localeCompare(a.date); });
  }

  /* ---------- نوشتن ---------- */
  async function putEntry(e) { await drWrite('u/' + me() + '/frs/' + e.id, e); S.fm.rsps.set(me() + '|' + e.id, e); fmReindex(); return e; }
  function newEntry(t, up, img, date, extra) {
    var id = 'ph' + Date.now().toString(36) + uid().slice(0, 4);
    return Object.assign({ id: id, fid: id, au: me(), k: 'pho', pid: S.P.id, t: t, up: up, img: img, date: date || dn2iso(todayDn()), cap: '', at: Date.now(), by: me() }, extra || {});
  }
  /* تاریخ عکس: زمان فایل اگر معقول است، وگرنه امروز */
  function fileDate(f) {
    var t = +f.lastModified; if (!t) return dn2iso(todayDn());
    var d = ts2dn(t), lo = safe(function () { return S.R.C[0].es - 60; }, todayDn() - 3650);
    return d >= lo && d <= todayDn() ? dn2iso(d) : dn2iso(todayDn());
  }
  function pickFiles(cb) {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.style.display = 'none'; document.body.appendChild(inp);
    inp.onchange = function () { var files = Array.from(inp.files || []); inp.remove(); if (files.length) cb(files); };
    inp.click();
  }
  async function upload(files, t) {
    var out = [];
    toast('در حال آماده‌سازی ' + dg(files.length) + ' عکس…');
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      try {
        var d = await drCompress(f); if (!d) { toast('«' + esc(f.name) + '» بیش از حد بزرگ است', 'bad'); continue; }
        var id = 'i' + Date.now().toString(36) + uid().slice(0, 4);
        await drWrite('u/' + me() + '/img/' + id, { id: id, pid: S.P.id, k: 'pho', d: d, at: Date.now() });
        S.dr.img.set(ik(me(), id), d);
        out.push(await putEntry(newEntry(t, me(), id, fileDate(f), { src: 'up' })));
      } catch (e) { drErr(e); break; }
    }
    if (out.length) toast(dg(out.length) + ' عکس به آلبوم «' + cut(taskLbl(t), 50) + '» اضافه شد', 'ok');
    return out;
  }
  var cut = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  /* آیا گزارشی از این عکس استفاده کرده است؟ */
  function usedInReports(up, img) {
    var hit = false; safe(function () { S.fm.forms.forEach(function (f) { if (!hit && f.tp === X.TP && f.rep && (f.rep.pho || []).some(function (p) { return p.up === up && p.img === img; })) hit = true; }); });
    var E = S.fmE; if (!hit && E && E.f && E.f.rep && (E.f.rep.pho || []).some(function (p) { return p.up === up && p.img === img; })) hit = true;
    return hit;
  }
  async function delEntry(e) {
    var mine = e.by === me() || e.au === me(); if (!mine && !S.me.owner) return toast('این عکس را کاربر دیگری اختصاص داده است؛ حذفش با خود او یا مالک برنامه است', 'bad');
    var owner = e.au || e.by;
    await drDelete('u/' + owner + '/frs/' + e.id); if (owner !== me()) await drQ(function () { return drTouchU(owner); });
    S.fm.rsps.delete(owner + '|' + e.id); fmReindex();
    /* خود عکس فقط وقتی پاک می‌شود که از آلبوم بارگذاری شده، جای دیگری اختصاص ندارد و در هیچ گزارشی نیامده */
    var other = album().some(function (x) { return x.up === e.up && x.img === e.img; });
    if (e.src === 'up' && !other && !usedInReports(e.up, e.img) && (e.up === me() || S.me.owner)) {
      try { await drDelete('u/' + e.up + '/img/' + e.img); S.dr.img.delete(ik(e.up, e.img)); } catch (x) { }
    }
  }

  /* ---------- پنجره‌ی آلبوم / انتخاب عکس ---------- */
  var M = null; /* { mode: 'pick'|'alb', t, tab: 'a'|'d', r1, r2, sel:Set, rec } */
  function tOpts(cur, pref) {
    var P = S.P, C = S.R.C, n = {}, h = '';
    album().forEach(function (e) { n[e.t] = (n[e.t] || 0) + 1; });
    var lbl = function (i) { var lv = String(C[i].wbs || '').split('.').length; return ' '.repeat(Math.max(0, lv - 2) * 3) + dg(C[i].wbs) + ' — ' + cut(P.tasks[i].name, 70) + (n[P.tasks[i].id] ? ' (' + dg(n[P.tasks[i].id]) + ' عکس)' : ''); };
    var opt = function (i) { var id = P.tasks[i].id; return '<option value="' + esc(id) + '"' + (id === cur ? ' selected' : '') + '>' + esc(lbl(i)) + '</option>'; };
    var pi = (pref || []).map(function (id) { return taskIndex(id); }).filter(function (i) { return i > 0; });
    var wi = Object.keys(n).map(function (id) { return taskIndex(id); }).filter(function (i) { return i > 0 && pi.indexOf(i) < 0; }).sort(function (a, b) { return a - b; });
    if (pi.length) h += '<optgroup label="فعالیت‌های این دوره">' + pi.map(opt).join('') + '</optgroup>';
    if (wi.length) h += '<optgroup label="فعالیت‌هایی که عکس دارند">' + wi.map(opt).join('') + '</optgroup>';
    h += '<optgroup label="همه‌ی فعالیت‌ها">'; for (var i = 1; i < P.tasks.length; i++) if (C[i]) h += opt(i); h += '</optgroup>';
    return '<option value="">— فعالیت را انتخاب کنید —</option>' + h;
  }
  function inRep(up, img) { var E = S.fmE; return !!(E && E.f && E.f.rep && (E.f.rep.pho || []).some(function (p) { return p.up === up && p.img === img && p.t === M.t; })); }
  function mBody() {
    var P = S.P, t = M.t, up = canUp(), pick = M.mode === 'pick';
    var pref = pick && S.fmE && S.fmE.f.rep && S.fmE.f.rep.snap ? (S.fmE.f.rep.snap.T.per || []).map(function (r) { return r.id; }) : [];
    var h = '<div class="cpr-pk">' + fld('فعالیت', '<select data-ch="fm.cpr.pk.t" aria-label="فعالیت">' + tOpts(t, pref) + '</select>');
    if (!t) return h + '<p class="hint">' + (pick ? 'فعالیتی را که عکسش در گزارش می‌آید انتخاب کنید. عکس‌های تازه هم به آلبوم همین فعالیت اضافه می‌شوند.' : 'فعالیت را انتخاب کنید تا عکس‌هایش را ببینید، عکس تازه بارگذاری کنید یا عکس‌های گزارش‌های روزانه را به آن اختصاص دهید.') + '</p></div>';
    var A = album().filter(function (e) { return e.t === t; }).sort(byNew);
    var D = drPhotos(M.r1, M.r2).filter(function (p) { return !A.some(function (e) { return e.up === p.up && e.img === p.img; }); });
    h += '<div class="tabs mt8" role="tablist"><button role="tab" aria-selected="' + (M.tab === 'a') + '" class="' + (M.tab === 'a' ? 'on' : '') + '" data-act="fm.cpr.pk.tab" data-arg="a">آلبوم این فعالیت (' + dg(A.length) + ')</button>'
      + '<button role="tab" aria-selected="' + (M.tab === 'd') + '" class="' + (M.tab === 'd' ? 'on' : '') + '" data-act="fm.cpr.pk.tab" data-arg="d">عکس‌های گزارش روزانه (' + dg(D.length) + ')</button></div>';
    var card = function (o, k, body) {
      var on = M.sel.has(k), used = pick && inRep(o.up, o.img), gone = miss.has(ik(o.up, o.img));
      return '<figure class="cpr-phk' + (on ? ' on' : '') + (used ? ' used' : '') + '" data-k="' + esc(ik(o.up, o.img)) + '">' + pic(o.up, o.img, 'عکس فعالیت', true)
        + (used ? '<span class="cpr-phb">در گزارش هست</span>' : gone ? '' : '<label class="cpr-phs"><input type="checkbox" ' + (on ? 'checked' : '') + ' data-ch="fm.cpr.pk.sel" data-k="' + esc(k) + '" aria-label="انتخاب عکس"></label>')
        + '<figcaption>' + body + '</figcaption></figure>';
    };
    if (M.tab === 'a') {
      h += '<div class="row gap4 mt8 mb8">' + (up ? '<button class="btn sm" data-act="fm.cpr.pk.up">' + ic('plus', 14) + ' بارگذاری عکس برای این فعالیت</button>' : '') + '<span class="xs mut">تاریخ عکس از زمان فایل برداشته می‌شود و قابل تغییر است.</span></div>';
      if (!A.length) h += '<p class="hint">این فعالیت هنوز عکسی ندارد. عکس تازه بارگذاری کنید یا از زبانه‌ی «عکس‌های گزارش روزانه» اختصاص دهید.</p>';
      else h += '<div class="cpr-phgrid">' + A.map(function (e) {
        var mine = e.by === me() || e.au === me(), ed = up && (mine || S.me.owner);
        var body = ed ? '<input class="cell" value="' + esc(e.cap || '') + '" placeholder="زیرنویس" data-ch="fm.cpr.pk.cap" data-key="' + esc(e.key) + '" aria-label="زیرنویس عکس">'
          + '<div class="row gap4" style="align-items:center">' + dpInput(e.date || '', 'data-ch="fm.cpr.pk.date" data-key="' + esc(e.key) + '" aria-label="تاریخ عکس" style="width:112px"') + '<button class="ib" data-act="fm.cpr.pk.del" data-key="' + esc(e.key) + '" aria-label="حذف از آلبوم" title="حذف از آلبوم">' + ic('trash', 13) + '</button></div>'
          : '<div class="sm">' + esc(e.cap || '') + '</div><div class="xs mut">' + esc(fmtIso(e.date)) + '</div>';
        return card(e, 'a:' + e.key, body + '<div class="xs mut3">' + esc(safe(function () { return drName(e.by); }, '')) + (e.src === 'dr' ? ' — از گزارش روزانه' : '') + '</div>');
      }).join('') + '</div>';
    } else {
      h += '<div class="row gap4 mt8 mb8" style="align-items:center;flex-wrap:wrap"><span class="sm">از</span><div style="width:130px">' + dpInput(M.r1, 'data-ch="fm.cpr.pk.r1" aria-label="از تاریخ"') + '</div><span class="sm">تا</span><div style="width:130px">' + dpInput(M.r2, 'data-ch="fm.cpr.pk.r2" aria-label="تا تاریخ"') + '</div><span class="xs mut">عکس‌های گزارش‌های تأییدشده یا فرستاده‌شده که هنوز به این فعالیت اختصاص ندارند</span></div>';
      if (!D.length) h += '<p class="hint">در این بازه عکسی در گزارش‌های روزانه نیست.</p>';
      else h += '<div class="cpr-phgrid">' + D.slice(0, 120).map(function (p) {
        return card(p, 'd:' + ik(p.up, p.img), '<div class="sm">' + esc(fmtIso(p.date)) + '</div><div class="xs mut">' + esc(safe(function () { return drUnitShort(p.u); }, p.u)) + (p.ok ? '' : ' — منتظر تأیید') + '</div>');
      }).join('') + '</div>' + (D.length > 120 ? '<p class="hint">' + dg(D.length - 120) + ' عکس دیگر هم هست؛ بازه را کوتاه‌تر کنید.</p>' : '');
    }
    return h + '</div>';
  }
  function mFoot() {
    var n = M.sel.size, pick = M.mode === 'pick', t = M.t;
    var left = pick ? MAXR - ((S.fmE && S.fmE.f.rep && S.fmE.f.rep.pho) || []).length : 0;
    var main = pick ? '<button class="btn pri" data-act="fm.cpr.pk.add"' + (n && t ? '' : ' disabled') + '>' + ic('check', 15) + ' افزودن ' + dg(n) + ' عکس به گزارش</button>' + (n > left ? '<span class="xs bad">حداکثر ' + dg(MAXR) + ' عکس در هر گزارش</span>' : '')
      : (M.tab === 'd' && canUp() ? '<button class="btn pri" data-act="fm.cpr.pk.asg"' + (n && t ? '' : ' disabled') + '>' + ic('check', 15) + ' اختصاص ' + dg(n) + ' عکس به این فعالیت</button>' : '');
    return '<button class="btn" data-act="modal.close">بستن</button>' + main;
  }
  function mDraw() {
    if (!M || !M.rec || S.modals.indexOf(M.rec) < 0) return;
    var b0 = M.rec.el.querySelector('.dlg-b'), sc = b0 ? b0.scrollTop : 0;
    setModal(mBody(), mFoot());
    var b = M.rec.el.querySelector('.dlg-b'); if (b) b.scrollTop = sc;
    mLoad();
  }
  function mLoad() {
    if (!M || !M.t) return;
    var list = M.tab === 'a' ? album().filter(function (e) { return e.t === M.t; }) : drPhotos(M.r1, M.r2).slice(0, 120);
    load(list, function () {
      if (!M || !M.rec || S.modals.indexOf(M.rec) < 0) return;
      /* فقط عکس‌ها را جایگزین کن تا تایپ و فوکوس به هم نخورد */
      M.rec.el.querySelectorAll('.cpr-phph').forEach(function (ph) {
        var fig = ph.closest('figure'), k = fig && fig.dataset.k; if (!k) return; var s = S.dr.img.get(k);
        if (s) { var im = document.createElement('img'); im.src = s; im.alt = 'عکس فعالیت'; im.dataset.act = 'fm.cpr.phv'; im.dataset.k = k; im.style.cursor = 'zoom-in'; ph.replaceWith(im); }
        else if (miss.has(k)) ph.textContent = 'عکس پیدا نشد';
      });
    });
  }
  function open(mode, t) {
    var E = S.fmE, x = (E && E.f && E.f.f) || {};
    M = { mode: mode, t: t || (M && M.t) || '', tab: 'a', sel: new Set(), r1: mode === 'pick' && x.d1 ? x.d1 : dn2iso(S.asOf - 30), r2: mode === 'pick' && x.d2 ? x.d2 : dn2iso(S.asOf) };
    M.rec = modal({ title: mode === 'pick' ? 'افزودن عکس به گزارش' : 'عکس‌های فعالیت‌ها', cls: 'wide', body: mBody(), foot: mFoot(), noFocus: true, onClose: function () { M = null; } });
    mLoad();
  }
  ACT['fm.cpr.alb'] = function () { if (!S.P) return; if (!drOn()) return toast('این بخش به اتصال حساب نیاز دارد', 'bad'); open('alb'); };
  CHG['fm.cpr.pk.t'] = function (el) { if (!M) return; M.t = el.value; M.sel = new Set(); mDraw(); };
  ACT['fm.cpr.pk.tab'] = function (el) { if (!M) return; M.tab = el.dataset.arg; mDraw(); };
  CHG['fm.cpr.pk.r1'] = function (el) { if (!M) return; M.r1 = el.dataset.v || M.r1; mDraw(); };
  CHG['fm.cpr.pk.r2'] = function (el) { if (!M) return; M.r2 = el.dataset.v || M.r2; mDraw(); };
  CHG['fm.cpr.pk.sel'] = function (el) { if (!M) return; if (el.checked) M.sel.add(el.dataset.k); else M.sel.delete(el.dataset.k); var fig = el.closest('figure'); if (fig) fig.classList.toggle('on', el.checked); var ft = M.rec.el.querySelector('.dlg-f'); if (ft) ft.innerHTML = mFoot(); };
  ACT['fm.cpr.pk.up'] = function () {
    if (!M || !M.t || !canUp()) return; var t = M.t;
    pickFiles(async function (files) {
      var out = await upload(files, t);
      if (M && M.mode === 'pick') out.forEach(function (e) { M.sel.add('a:' + me() + '|' + e.id); });
      mDraw();
    });
  };
  CHG['fm.cpr.pk.cap'] = async function (el) {
    var e = S.fm.rsps.get(el.dataset.key); if (!e) return; var v = el.value.trim(); if (v === (e.cap || '')) return;
    var g = Object.assign({}, e, { cap: v, upd: Date.now() }), owner = e.au || e.by;
    try { if (owner === me()) await putEntry(g); else if (S.me.owner) { await drWrite('u/' + owner + '/frs/' + e.id, g); await drQ(function () { return drTouchU(owner); }); S.fm.rsps.set(el.dataset.key, g); } } catch (x) { drErr(x); }
  };
  CHG['fm.cpr.pk.date'] = async function (el) {
    var e = S.fm.rsps.get(el.dataset.key); if (!e || !el.dataset.v) return;
    var g = Object.assign({}, e, { date: el.dataset.v, upd: Date.now() }), owner = e.au || e.by;
    try { if (owner === me()) await putEntry(g); else if (S.me.owner) { await drWrite('u/' + owner + '/frs/' + e.id, g); await drQ(function () { return drTouchU(owner); }); S.fm.rsps.set(el.dataset.key, g); } mDraw(); } catch (x) { drErr(x); }
  };
  ACT['fm.cpr.pk.del'] = async function (el) {
    var e = S.fm.rsps.get(el.dataset.key); if (!e) return;
    if (!(await confirmDlg('این عکس از آلبوم فعالیت برداشته شود؟' + (usedInReports(e.up, e.img) ? ' در گزارش‌هایی که این عکس را دارند می‌ماند.' : ''), { ok: 'برداشتن', danger: true }))) return;
    try { await delEntry(Object.assign({ key: el.dataset.key }, e)); M && M.sel.delete('a:' + el.dataset.key); mDraw(); } catch (x) { drErr(x); }
  };
  /* اختصاص عکس‌های گزارش روزانه به فعالیت */
  async function assignSel(t) {
    var D = drPhotos(M.r1, M.r2), out = [];
    for (var k of M.sel) {
      if (k.indexOf('d:') !== 0) continue; var p = D.find(function (z) { return 'd:' + ik(z.up, z.img) === k; }); if (!p) continue;
      var have = album().find(function (e) { return e.t === t && e.up === p.up && e.img === p.img; });
      out.push(have || await putEntry(newEntry(t, p.up, p.img, p.date, { src: 'dr', rk: p.rk })));
    }
    return out;
  }
  ACT['fm.cpr.pk.asg'] = async function () {
    if (!M || !M.t || !canUp()) return;
    try { var out = await assignSel(M.t); M.sel = new Set(); M.tab = 'a'; toast(dg(out.length) + ' عکس به «' + cut(taskLbl(M.t), 50) + '» اختصاص یافت', 'ok'); mDraw(); } catch (x) { drErr(x); }
  };
  ACT['fm.cpr.pk.add'] = async function () {
    var E = S.fmE; if (!M || !M.t || !E || E.ro || !X.isCpr(E.f)) return;
    var rep = X.repOf(E.f), cur = rep.pho || [], room = MAXR - cur.length;
    if (room <= 0) return toast('حداکثر ' + dg(MAXR) + ' عکس در هر گزارش', 'bad');
    try {
      var t = M.t, ents = [];
      if (canUp()) ents = ents.concat(await assignSel(t));
      M.sel.forEach(function (k) { if (k.indexOf('a:') === 0) { var e = S.fm.rsps.get(k.slice(2)); if (e) ents.push(e); } });
      var add = ents.filter(function (e, i) { return ents.findIndex(function (z) { return z.up === e.up && z.img === e.img; }) === i && !cur.some(function (p) { return p.up === e.up && p.img === e.img && p.t === t; }); }).slice(0, room);
      rep.pho = cur.concat(add.map(function (e) { return { id: e.id, t: t, up: e.up, img: e.img, date: e.date || '', cap: e.cap || '' }; }));
      E.dirty = true; closeModal(); render();
      toast(dg(add.length) + ' عکس به گزارش اضافه شد', 'ok');
    } catch (x) { drErr(x); }
  };

  /* ---------- بخش گزارش ---------- */
  function groups(rep) {
    var g = [], by = {};
    (rep.pho || []).forEach(function (p, i) { if (!by[p.t]) { by[p.t] = { t: p.t, list: [] }; g.push(by[p.t]); } by[p.t].list.push({ p: p, i: i }); });
    return g;
  }
  function edSec(f, rep) {
    var L = rep.pho || [], up = canUp();
    var h = '<div class="row gap4 mt8 mb8" style="flex-wrap:wrap"><button class="btn sm" data-act="fm.cpr.padd">' + ic('plus', 14) + ' افزودن عکس</button><button class="btn sm" data-act="fm.cpr.alb">' + ic('folder', 14) + ' آلبوم عکس فعالیت‌ها</button><span class="xs mut">' + dg(L.length) + ' از ' + dg(MAXR) + ' عکس؛ زیرنویس هر عکس فقط در همین گزارش است</span></div>';
    if (!L.length) return h + '<p class="hint" style="margin:0">هنوز عکسی انتخاب نشده. «افزودن عکس» فعالیت را می‌پرسد و عکس‌های آلبوم آن فعالیت یا عکس‌های گزارش‌های روزانه‌ی همین دوره را نشان می‌دهد.</p>';
    groups(rep).forEach(function (g) {
      h += '<div class="cpr-phg"><div class="cpr-pht">' + esc(taskLbl(g.t)) + '</div><div class="cpr-phgrid">' + g.list.map(function (o) {
        var p = o.p;
        return '<figure class="cpr-phk">' + pic(p.up, p.img, p.cap || 'عکس', true)
          + '<button class="ib cpr-phx" data-act="fm.cpr.pdel" data-i="' + o.i + '" aria-label="برداشتن از گزارش" title="برداشتن از گزارش">' + ic('trash', 13) + '</button>'
          + '<figcaption><input class="cell" value="' + esc(p.cap || '') + '" placeholder="زیرنویس در گزارش" data-ch="fm.cpr.pcap" data-i="' + o.i + '" data-fid="cpr|pcap|' + o.i + '" aria-label="زیرنویس عکس"><div class="row gap4" style="align-items:center"><span class="xs mut">' + esc(p.date ? fmtIso(p.date) : '') + '</span><span style="flex:1"></span>'
          + '<button class="ib" data-act="fm.cpr.pmv" data-i="' + o.i + '" data-d="-1" aria-label="عکس قبلی" title="جلوتر">→</button><button class="ib" data-act="fm.cpr.pmv" data-i="' + o.i + '" data-d="1" aria-label="عکس بعدی" title="عقب‌تر">←</button></div></figcaption></figure>';
      }).join('') + '</div></div>';
    });
    load(L, function () { if (S.fmE && S.fmE.f === f) render(); });
    return h;
  }
  var PCSS = '<style>.cpr-p .cpr-pg{margin:4px 0 8px;page-break-inside:auto}.cpr-p .cpr-pgt{font-size:10.5px;font-weight:700;margin:6px 0 4px}'
    + '.cpr-p .cpr-pgrid{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px}.cpr-p .cpr-pgrid figure{margin:0;break-inside:avoid;page-break-inside:avoid;border:1px solid #c9d2d8;padding:3px}'
    + '.cpr-p .cpr-pgrid img{display:block;width:100%;height:62mm;object-fit:contain;background:#f3f5f7}.cpr-p .cpr-pgrid figcaption{font-size:9.5px;padding:3px 2px 1px;line-height:1.6}.cpr-p .cpr-pgrid figcaption span{color:#66737d}'
    + '.cpr-p .cpr-pgrid .cpr-pph{height:62mm;display:flex;align-items:center;justify-content:center;color:#888;font-size:9px;background:#f3f5f7}</style>';
  function prSec(f, rep) {
    var L = rep.pho || []; if (!L.length) return '';
    var h = PCSS;
    groups(rep).forEach(function (g) {
      h += '<div class="cpr-pg"><div class="cpr-pgt">' + esc(taskLbl(g.t)) + '</div><div class="cpr-pgrid">' + g.list.map(function (o) {
        var p = o.p, s = src(p.up, p.img); if (!s && miss.has(ik(p.up, p.img))) return '';
        return '<figure>' + (s ? '<img src="' + s + '" alt="' + esc(p.cap || 'عکس پیشرفت کار') + '">' : '<div class="cpr-pph">در حال بارگذاری عکس…</div>') + '<figcaption>' + esc(p.cap || '') + (p.date ? ' <span>(' + esc(fmtIso(p.date)) + ')</span>' : '') + '</figcaption></figure>';
      }).join('') + '</div></div>';
    });
    return h;
  }
  X.addSec(['pho', 'تصاویر پیشرفت کار', 1, [], { ed: edSec, pr: prSec }], 'cw');

  var edp = function (fn, rr) { fmEd(function (f) { if (X.isCpr(f)) fn(X.repOf(f)); }, rr); };
  ACT['fm.cpr.padd'] = function () {
    var E = S.fmE; if (!E || E.ro || !X.isCpr(E.f)) return;
    if (((X.repOf(E.f).pho) || []).length >= MAXR) return toast('حداکثر ' + dg(MAXR) + ' عکس در هر گزارش', 'bad');
    var last = (E.f.rep.pho || []).slice(-1)[0];
    open('pick', last ? last.t : '');
  };
  ACT['fm.cpr.pdel'] = function (el) { edp(function (rp) { var i = +el.dataset.i; rp.pho = (rp.pho || []).filter(function (p, j) { return j !== i; }); }, true); };
  CHG['fm.cpr.pcap'] = function (el) { edp(function (rp) { var p = (rp.pho || [])[+el.dataset.i]; if (p) p.cap = el.value.trim(); }); };
  ACT['fm.cpr.pmv'] = function (el) {
    edp(function (rp) {
      var L = rp.pho || [], i = +el.dataset.i, d = +el.dataset.d, p = L[i]; if (!p) return;
      /* جابه‌جایی فقط بین عکس‌های همان فعالیت */
      var j = i + d; while (j >= 0 && j < L.length && L[j].t !== p.t) j += d;
      if (j < 0 || j >= L.length) return; L[i] = L[j]; L[j] = p;
    }, true);
  };

  /* چاپ و پیش‌نمایش: پیش از چاپ عکس‌ها بار شوند */
  var _pr = ACT['fm.print'];
  if (typeof _pr === 'function') ACT['fm.print'] = async function () {
    var E = S.fmE, args = arguments, self = this;
    if (E && E.f && X.isCpr(E.f) && ((E.f.rep || {}).pho || []).length) {
      var need = E.f.rep.pho.filter(function (p) { return !src(p.up, p.img); });
      if (need.length) { toast('در حال آماده‌سازی عکس‌ها برای چاپ…'); await load(need); }
      var gone = E.f.rep.pho.filter(function (p) { return !src(p.up, p.img); }).length;
      if (gone) toast(dg(gone) + ' عکس پیدا نشد و در چاپ نمی‌آید؛ در بخش «تصاویر پیشرفت کار» آن را بردارید یا عوض کنید', 'bad');
    }
    return _pr.apply(self, args);
  };
  var _op = ACT['fm.open'];
  if (typeof _op === 'function') ACT['fm.open'] = function (el) {
    var r = _op.apply(this, arguments);
    try { var E = S.fmE; if (E && E.f && X.isCpr(E.f) && ((E.f.rep || {}).pho || []).length) load(E.f.rep.pho, function () { if (S.fmE === E) render(); }); } catch (e) { }
    return r;
  };

  /* دکمه‌ی «عکس‌های فعالیت‌ها» در صفحه‌ی فهرست گزارش‌های کارفرما */
  var _af = window.tlAfter;
  if (typeof _af === 'function') window.tlAfter = function () {
    var r = _af.apply(this, arguments);
    try {
      if (S.view !== 'frm' || S.fmE || !S.P) return r;
      var main = $('#main'), bar = main && main.querySelector('.acts.mb8');
      if (bar && bar.querySelector('[data-act="fm.new"][data-tp="' + X.TP + '"]') && !bar.querySelector('[data-act="fm.cpr.alb"]'))
        bar.querySelector('[data-act="fm.new"][data-tp="' + X.TP + '"]').insertAdjacentHTML('afterend', '<button class="btn sm" data-act="fm.cpr.alb">' + ic('folder', 14) + ' عکس‌های فعالیت‌ها</button>');
    } catch (e) { }
    return r;
  };

  window.CPRPH = { album: album, drPhotos: drPhotos, open: open, load: load, MAXR: MAXR };

  var css = document.createElement('style');
  css.textContent =
    '.cpr-phgrid{display:flex;flex-wrap:wrap;gap:10px}' +
    '.cpr-phk{margin:0;position:relative;width:176px;border:1px solid var(--line);border-radius:var(--r);padding:4px;background:var(--sheet)}' +
    '.cpr-phk.on{outline:2px solid var(--brand);outline-offset:1px}.cpr-phk.used{opacity:.6}' +
    '.cpr-phk img,.cpr-phph{width:100%;height:122px;object-fit:cover;border-radius:calc(var(--r) - 2px);display:block;background:var(--stripe)}' +
    '.cpr-phph{display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--ink3)}' +
    '.cpr-phk figcaption{display:flex;flex-direction:column;gap:3px;padding-top:4px}.cpr-phk figcaption .cell{width:100%}' +
    '.cpr-phs{position:absolute;top:8px;inset-inline-start:8px;background:var(--sheet);border-radius:4px;padding:2px 4px;box-shadow:0 1px 4px rgba(0,0,0,.25)}' +
    '.cpr-phb{position:absolute;top:8px;inset-inline-start:8px;background:var(--sheet);border-radius:4px;padding:1px 6px;font-size:11px;box-shadow:0 1px 4px rgba(0,0,0,.25)}' +
    '.cpr-phk .cpr-phx{position:absolute;top:8px;inset-inline-end:8px;background:var(--sheet);box-shadow:0 1px 4px rgba(0,0,0,.25)}' +
    '.cpr-phg{margin-bottom:10px}.cpr-pht{font-weight:600;font-size:13px;margin:6px 0}' +
    '@media (max-width:640px){.cpr-phk{width:calc(50% - 6px)}}';
  document.head.appendChild(css);
})();

