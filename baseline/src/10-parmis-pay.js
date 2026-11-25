
/* ====================================================================
   parmis-pay.js — زنجیره‌ی پرداخت: برنامه‌ی پرداخت، آزادسازی، دسته‌ی پرداخت
   --------------------------------------------------------------------
   چهار لایه، جدا از هم (منطبق بر SAP Payment Release / Oracle Scheduled Payments):

     ۱. بدهی        — خالص تأییدشده‌ی صورت‌وضعیت یا قرارداد. ثابت است و
                       با هیچ تصمیم پرداختی کم و زیاد نمی‌شود.
     ۲. برنامه‌ی     — یک بدهی، چند «خط پرداخت» با تاریخ و مبلغ خودش.
        پرداخت        مدیرعامل تکه می‌کند؛ بدهی دست‌نخورده می‌ماند.
     ۳. آزادسازی    — هر خط جدا آزاد یا مسدود می‌شود، با دلیل و تاریخ
                       بازبینی. امضا با «صاحب تعهد» است، نه یک نقش ثابت.
     ۴. دسته‌ی       — مالی خط‌های آزادشده و سررسیدشده را در یک دسته
        پرداخت        می‌گذارد، با موجودی بانک می‌سنجد و تأیید می‌کند.
                       تا این لحظه هیچ پولی حرکت نکرده است.

   سازگاری رو به عقب: درخواستی که برنامه‌ی پرداخت ندارد، دقیقاً مثل قبل
   یک خط کامل است؛ و q.paid همچنان پر می‌شود تا prqState، دفتر حساب
   پیمانکار، فازهای صورت‌وضعیت و گزارش‌ها بدون تغییر کار کنند.

   این فایل بعد از fix.js بار می‌شود تا قلاب‌هایش بیرونی‌ترین باشند.
   ==================================================================== */
'use strict';
(function () {
  if (typeof prqL !== 'function' || typeof WF_ROLES === 'undefined') return;

  const r0 = v => Math.round(+v || 0);
  const nOf = (v, d) => { const n = +v; return isFinite(n) ? n : d; };

  /* ================================================================
     ۱) نقش‌های تازه — بازرگانی و اداری، هر دو با دامنه‌ی شرکت
     ================================================================ */
  try {
    const add = [['com', 'بازرگانی (دفتر مرکزی)', 'c', ''], ['adh', 'اداری و منابع انسانی', 'c', '']];
    add.forEach(r => { if (!WF_ROLES.some(x => x[0] === r[0])) WF_ROLES.push(r); });
  } catch (e) { errLog(e, 'pay0'); }

  /* ================================================================
     ۲) برنامه‌ی پرداخت روی درخواست — q.sch
     هر خط: { i, amt, date, prio, hold:{why,by,at,next}|null }
     نبودِ q.sch یعنی یک خط کامل با سررسید q.due — رفتار قبلی
     ================================================================ */
  const PRIO = { u: ['فوری', 'bad'], n: ['عادی', ''], d: ['قابل تعویق', 'mut'] };
  window.PAY_PRIO = PRIO;

  function pschOf(q) {
    if (!q) return [];
    if (Array.isArray(q.sch) && q.sch.length) return q.sch;
    return [{ i: 'l1', amt: r0(q.amt), date: q.due || '', prio: 'n', _v: 1 }];
  }
  /* خط‌ها را واقعی کن (وقتی می‌خواهیم تغییرشان بدهیم) */
  function pschReal(q) {
    if (!Array.isArray(q.sch) || !q.sch.length) q.sch = pschOf(q).map(x => ({ i: x.i, amt: x.amt, date: x.date, prio: x.prio }));
    return q.sch;
  }
  const pschSum = q => pschOf(q).reduce((a, x) => a + r0(x.amt), 0);

  /* پرداخت‌های واقعی: q.pays (چندتایی) با آینه‌ی q.paid برای سازگاری */
  const payListOf = q => Array.isArray(q && q.pays) ? q.pays : [];
  function payPaid(q) {
    if (!q) return 0;
    const L = payListOf(q);
    if (L.length) return L.reduce((a, x) => a + r0(x.amt), 0);
    return q.paid ? r0(q.paid.amt != null ? q.paid.amt : q.amt) : 0;
  }
  const payLeft = q => Math.max(0, r0(q.amt) - payPaid(q));
  /* پرداخت‌شده‌ی هر خط */
  const payLinePaid = (q, i) => payListOf(q).filter(x => x.line === i).reduce((a, x) => a + r0(x.amt), 0);
  const payLineLeft = (q, L) => Math.max(0, r0(L.amt) - payLinePaid(q, L.i));

  /* وضعیت خط: مسدود / آزاد / سررسید گذشته / تسویه */
  function pschLineSt(q, L) {
    if (payLineLeft(q, L) <= 0.5) return ['done', 'پرداخت‌شده', 'done'];
    if (L.hold) return ['hold', 'مسدود — ' + (L.hold.why || 'بدون دلیل'), 'late'];
    const d = L.date ? iso2dn(L.date) : null, t = todayDn();
    if (d != null && d < t) return ['late', 'سررسید گذشته', 'warn'];
    if (d != null && d > t) return ['soon', 'سررسید ' + fmtD(d), 'prog'];
    return ['due', 'آماده‌ی پرداخت', 'warn'];
  }
  /* خطی که می‌تواند وارد دسته‌ی پرداخت شود */
  const pschPayable = (q, L) => !L.hold && payLineLeft(q, L) > 0.5 && (!L.date || iso2dn(L.date) <= todayDn());

  window.pschOf = pschOf; window.pschReal = pschReal; window.pschSum = pschSum;
  window.payPaid = payPaid; window.payLeft = payLeft; window.payLineLeft = payLineLeft;
  window.pschLineSt = pschLineSt; window.pschPayable = pschPayable; window.payListOf = payListOf;

  /* ================================================================
     ۳) صاحب تعهد: امضای آزادسازی از روی مبدأ درخواست
     ================================================================ */
  const PAY_OWN0 = [
    ['sst', 'صورت‌وضعیت پیمانکار جزء', 'pm'],
    ['sb', 'پیش‌پرداخت یا آزادسازی سپرده‌ی پیمانکار', 'pm'],
    ['po', 'سفارش خرید', 'com'],
    ['inv', 'فاکتور خرید', 'com'],
    ['cmt', 'قسط قرارداد یا تعهد', '*'],   /* از روی خود قرارداد */
    ['hr', 'حقوق، بیمه و اداری', 'adh'],
    ['free', 'درخواست آزاد', '?']          /* سرپرست واحد درخواست‌کننده */
  ];
  window.PAY_OWN0 = PAY_OWN0;
  const payOwnCfg = () => { try { return (S.acl && S.acl.payOwn) || {}; } catch (e) { return {}; } };

  /* مبدأ درخواست */
  function paySrcOf(q) {
    if (!q) return 'free';
    if (q.sst) return 'sst';
    if (q.sb) return 'sb';
    if (q.po) return 'po';
    if (q.inv) return 'inv';
    if (q.cmt || q.kid) return 'cmt';
    if (q.hr) return 'hr';
    return 'free';
  }
  /* صاحب قرارداد: پروژه یا بازرگانی، از روی نوع تعهد */
  function payCmtOwner(q) {
    try {
      const m = q.cmt ? cmtL().find(x => x.id === q.cmt) : null;
      if (!m) return 'pm';
      return m.type === 'sc' ? 'pm' : 'com';          /* پیمانکار جزء → پروژه، بقیه → بازرگانی */
    } catch (e) { return 'pm'; }
  }
  /* نقش امضاکننده‌ی آزادسازی + دلیلش، و اینکه مبدأ صاحب دارد یا نه */
  function payOwner(q) {
    const src = paySrcOf(q), cfg = payOwnCfg();
    let r = cfg[src] || (PAY_OWN0.find(x => x[0] === src) || [, , 'pm'])[2];
    if (r === '*') r = payCmtOwner(q);
    const nm = (PAY_OWN0.find(x => x[0] === src) || [, src])[1];
    if (r === '?') {
      /* درخواست آزاد: سرپرست واحد درخواست‌کننده؛ اگر تعیین نشده، مالی دفتر مرکزی با نشان نقص */
      const u = payUnitHead(q.by);
      return u ? { role: u, src, srcN: nm, why: 'سرپرست واحد درخواست‌کننده' }
        : { role: 'hq', src, srcN: nm, why: 'مبدأ بدون صاحب — به مالی دفتر مرکزی رفت', gap: 1 };
    }
    return { role: r, src, srcN: nm, why: nm };
  }
  /* سرپرست واحد یک کاربر، از روی نگاشت تنظیم‌شده */
  function payUnitHead(uid) {
    try { const M = (S.acl && S.acl.unitHead) || {}; return M[uid] || M['*'] || ''; } catch (e) { return ''; }
  }
  window.paySrcOf = paySrcOf; window.payOwner = payOwner;

  /* ================================================================
     ۴) سقف تجمعی: شرط مبلغ روی کل تعهد، نه روی خط
     بدون این، می‌شود یک بدهی بزرگ را تکه کرد تا زیر سقف بماند و
     مسیر مدیرعامل را دور زد — همان چیزی که ماتریس‌های اختیار منع می‌کنند.
     ================================================================ */
  function payObligTotal(q) {
    try {
      if (q.sst) { const o = rsSL().find(x => x.id === q.sst); if (o && o.cov) return r0(o.cov.pay) || r0(q.amt); }
      if (q.cmt) { const m = cmtL().find(x => x.id === q.cmt); if (m) return r0(cmtIsCc && cmtIsCc(m) ? m.orig : m.amount) || r0(q.amt); }
      if (q.sb && !q.rel) { /* پیش‌پرداخت: کل پیش‌پرداخت همان پیمانکار */
        const same = prqL().filter(x => x.sb === q.sb && !x.rel && !x.cx);
        return same.reduce((a, x) => a + r0(x.amt), 0) || r0(q.amt);
      }
      /* خط‌های دیگر همان درخواست هم جمع می‌شوند */
      return Math.max(r0(q.amt), pschSum(q));
    } catch (e) { errLog(e, 'payOT'); return r0(q.amt); }
  }
  window.payObligTotal = payObligTotal;

  try {
    const v0 = WF_SUBJ.pay.val;
    WF_SUBJ.pay.val = function (q) {
      const v = v0.apply(this, arguments);
      try {
        S.wf._q = q;                                  /* برای حل نقش «صاحب تعهد» در همین حل مسیر */
        const tot = payObligTotal(q);
        if (tot > (+q.amt || 0)) { v.amt = p2pIrr(tot, q.cur); v.amTot = tot; v.amLine = +q.amt || 0; }
      } catch (e) { errLog(e, 'payV'); }
      return v;
    };
  } catch (e) { errLog(e, 'pay1'); }

  /* ================================================================
     ۵) الگوی پیش‌فرض زنجیره: آزادسازی با صاحب تعهد، سپس مالی، سپس مدیرعامل
     فقط وقتی اعمال می‌شود که مدیر، الگوی خودش را منتشر نکرده باشد.
     ================================================================ */
  /* الگوی موجود برنامه دست‌نخورده می‌ماند؛ فقط مرحله‌ی «آزادسازی با صاحب تعهد»
     به ابتدای آن افزوده و نام مرحله‌ی مدیرعامل گویاتر می‌شود. مسیر جداگانه‌ی
     صورت‌وضعیت پیمانکار (کارشناس مالی ← مدیر مالی) سر جای خودش است. */
  try {
    const D = WF_DEF0.pay;
    if (D && Array.isArray(D.steps) && !D.steps.some(x => (x.ap || []).some(a => a.r === '@own'))) {
      D.steps.unshift({ id: 'sown', n: 'تأیید آزادسازی — صاحب تعهد', ap: [{ r: '@own' }], mode: 'one', days: 2 });
      const ceo = D.steps.find(x => (x.ap || []).some(a => a.r === 'ceo'));
      if (ceo) ceo.n = 'تعیین مبلغ و تاریخ پرداخت — مدیرعامل';
    }
  } catch (e) { errLog(e, 'pay2'); }

  /* نقش پویای «@own» → نقش واقعی همان درخواست */
  try {
    const u0 = wfRoleUsers;
    wfRoleUsers = function (role, pid) {
      if (role !== '@own') return u0.apply(this, arguments);
      try {
        const q = S.wf && S.wf._q; const r = q ? payOwner(q).role : 'pm';
        return u0.call(this, r, pid);
      } catch (e) { errLog(e, 'pay3'); return u0.call(this, 'pm', pid); }
    };
  } catch (e) { errLog(e, 'pay4'); }

  /* ================================================================
     ۶) ثبت پرداخت چندتایی — q.pays، با آینه‌ی q.paid
     ================================================================ */
  function payRegister(q, p) {
    const L = Array.isArray(q.pays) ? q.pays : (q.pays = []);
    L.push(Object.assign({ id: 'pv' + uid().slice(0, 6), at: Date.now(), by: S.db.uid }, p));
    const left = payLeft(q);
    /* آینه برای سازگاری: آخرین پرداخت، و فقط وقتی کامل شد بسته می‌شود */
    if (left <= 0.5) q.paid = Object.assign({}, L[L.length - 1], { amt: payPaid(q) });
    else delete q.paid;
    return L[L.length - 1];
  }
  window.payRegister = payRegister;

})();

/* ====================================================================
   بخش دوم — تصمیم پرداخت: کل مبلغ / تقسیم به چند خط / مسدودسازی با تاریخ
   بدهی (q.amt) هیچ‌وقت عوض نمی‌شود؛ فقط زمان‌بندی خروج پول تکه می‌شود،
   پس امضای گردش کار باطل نمی‌شود و درخواست دوباره به اول برنمی‌گردد.
   ==================================================================== */
(function () {
  if (typeof pschOf !== 'function' || typeof wfPanelHtml !== 'function') return;
  const r0 = v => Math.round(+v || 0);

  const payQ = id => (prqL() || []).find(x => x.id === id) || null;
  const payRO = () => typeof isRO === 'function' && isRO();

  /* ---------- جدول برنامه‌ی پرداخت ---------- */
  function pschTbl(q, ed) {
    const L = pschOf(q), sum = pschSum(q), gap = r0(q.amt) - sum;
    const rows = L.map((x, k) => {
      const st = pschLineSt(q, x), left = payLineLeft(q, x), done = left <= 0.5;
      const act = !ed || done ? '' :
        (x.hold
          ? `<button class="btn sm" data-act="pay.unhold" data-id="${q.id}" data-i="${x.i}">آزادسازی</button>`
          : `<button class="btn sm" data-act="pay.hold" data-id="${q.id}" data-i="${x.i}">فعلاً نه</button>`)
        + (L.length > 1 ? ` <button class="ib" data-act="pay.lndel" data-id="${q.id}" data-i="${x.i}" title="حذف این خط و افزودن مبلغش به خط آخر">${ic('x', 13)}</button>` : '');
      return `<tr${done ? ' class="mut"' : ''}><td class="nw">${dg(k + 1)}</td><td class="n"><b>${money(x.amt)}</b></td>`
        + `<td class="nw">${x.date ? fmtIso(x.date) : '—'}</td>`
        + `<td class="sm">${(PAY_PRIO[x.prio || 'n'] || PAY_PRIO.n)[0]}</td>`
        + `<td><span class="chip ${st[2]}"><i></i>${esc(st[1])}</span>${x.hold && x.hold.why ? `<div class="xs mut">${esc(x.hold.why)}</div>` : ''}</td>`
        + `<td class="nw">${act}</td></tr>`;
    }).join('');
    const foot = `<tr class="tot"><td colspan="1"><b>جمع</b></td><td class="n"><b>${money(sum)}</b></td><td colspan="4" class="sm">${gap === 0 ? `برابر مبلغ درخواست` : `<span class="bad">اختلاف با مبلغ درخواست: ${money(gap)}</span>`}</td></tr>`;
    return xT([['#', 0, 'width:34px'], ['مبلغ', 1], ['سررسید', 0, 'width:96px'], ['اولویت', 0, 'width:90px'], ['وضعیت'], ['', 0, 'width:150px']], rows + foot);
  }

  /* ---------- بلوک تصمیم در پنجره‌ی تأیید ---------- */
  function payDecideHtml(q, canEd) {
    const L = pschOf(q), one = L.length === 1 && !L[0].hold;
    const own = payOwner(q), tot = payObligTotal(q);
    const info = `<div class="grid g3 mb8">`
      + `<div><span class="xs mut">مبدأ درخواست</span><div><b>${esc(own.srcN)}</b></div></div>`
      + `<div><span class="xs mut">امضای آزادسازی با</span><div><b>${esc(wfRoleN(own.role))}</b>${own.gap ? ' <span class="chip warn"><i></i>مبدأ بدون صاحب</span>' : ''}</div></div>`
      + `<div><span class="xs mut">کل تعهد (مبنای سقف)</span><div><b>${money(tot)}</b>${tot > r0(q.amt) ? ` <span class="xs mut">— این درخواست ${money(q.amt)}</span>` : ''}</div></div></div>`;
    const btn = canEd ? `<div class="row gap6 mt8" style="flex-wrap:wrap">`
      + `<button class="btn sm" data-act="pay.split" data-id="${q.id}">${ic('money', 14)} تقسیم پرداخت به چند قسمت</button>`
      + (one ? `<button class="btn sm" data-act="pay.hold" data-id="${q.id}" data-i="${L[0].i}">فعلاً پرداخت نشود</button>` : '')
      + `</div>` : '';
    return `<div class="sheet mb8"><div class="sh"><h3>برنامه‌ی پرداخت</h3><span class="xs mut">بدهی ثابت است؛ اینجا فقط تعیین می‌شود پول کی و چقدر برود</span></div><div class="sb">`
      + info + pschTbl(q, canEd) + btn
      + `<p class="hint mt8">«فعلاً پرداخت نشود» بدهی را حذف نمی‌کند: خط مسدود می‌ماند، سر تاریخ بازبینی دوباره در کارتابل می‌آید و تأیید همین درخواست هم باطل نمی‌شود.</p>`
      + `</div></div>`;
  }

  /* قلاب روی پنجره‌ی بررسی گردش کار */
  {
    const p0 = wfPanelHtml;
    window.wfPanelHtml = function (key) {
      let h = p0.apply(this, arguments);
      try {
        const sub = S.wf.subs.get(key); if (!sub || sub.type !== 'pay') return h;
        const q = WF_SUBJ.pay.get(sub.ref);
        if (!q) return h.replace('<div class="mb8">', '<div class="banner mb8">' + ic('warn', 16) + '<div>برای دیدن و تغییر برنامه‌ی پرداخت، «باز کردن سند» را بزنید تا پروژه‌ی مربوط باز شود.</div></div><div class="mb8">');
        const W = wfState(sub), mine = wfMine(sub, W);
        const canEd = !!mine && !payRO() && W.st === 'sub';
        const k = h.indexOf('<div class="mb8">');
        const blk = payDecideHtml(q, canEd);
        h = k > 0 ? h.slice(0, k) + blk + h.slice(k) : blk + h;
      } catch (e) { errLog(e, 'payP'); }
      return h;
    };
  }

  /* ---------- تقسیم پرداخت ---------- */
  ACT['pay.split'] = el => {
    const q = payQ(el.dataset.id); if (!q || payRO()) return;
    const L = pschOf(q).map(x => Object.assign({}, x));
    const row = (x, k) => `<tr data-k="${k}"><td class="nw">${dg(k + 1)}</td>`
      + `<td><input type="text" class="numi psA" value="${fmtN(x.amt, 0)}" inputmode="decimal"></td>`
      + `<td>${dpInput(x.date || dn2iso(todayDn()), 'class="psD"')}</td>`
      + `<td><select class="psP">${Object.keys(PAY_PRIO).map(p => `<option value="${p}" ${(x.prio || 'n') === p ? 'selected' : ''}>${PAY_PRIO[p][0]}</option>`).join('')}</select></td>`
      + `<td class="nw"><button class="ib" data-act="pay.srow" data-d="-1" title="حذف این سطر">${ic('x', 13)}</button></td></tr>`;
    modal({
      title: 'تقسیم پرداخت — ' + esc(q.no || ''), cls: 'mid',
      body: `<p style="margin-top:0">مبلغ این درخواست <b>${money(q.amt)}</b> ${esc(curL(q.cur))} است و تغییر نمی‌کند. فقط تعیین کنید چه مقدار، کِی پرداخت شود.</p>`
        + `<div class="twrap free"><table class="tbl dense" id="psT"><thead><tr><th style="width:34px">#</th><th>مبلغ</th><th style="width:150px">سررسید</th><th style="width:120px">اولویت</th><th style="width:40px"></th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>`
        + `<div class="row gap6 mt8"><button class="btn sm" data-act="pay.srow" data-d="1">${ic('plus', 14)} افزودن قسمت</button><span style="flex:1"></span><span class="sm">جمع: <b id="psSum">—</b> از <b>${money(q.amt)}</b></span></div>`
        + `<p class="hint mt8">جمع قسمت‌ها باید دقیقاً برابر مبلغ درخواست باشد. قسمتی که سررسیدش نرسیده وارد دسته‌ی پرداخت نمی‌شود.</p>`,
      foot: `<button class="btn" data-act="modal.close">انصراف</button><button class="btn pri" data-act="pay.splitgo" data-id="${q.id}">ثبت برنامه</button>`
    });
    setTimeout(paySum, 60);
  };
  function paySum() {
    const t = $('#psT'); if (!t) return;
    const s = [...t.querySelectorAll('.psA')].reduce((a, x) => a + (+drNum(x.value) || 0), 0);
    const e = $('#psSum'); if (e) e.textContent = money(s);
  }
  ACT['pay.srow'] = el => {
    const t = $('#psT'); if (!t) return; const tb = t.tBodies[0];
    if (el.dataset.d === '1') {
      const k = tb.rows.length;
      tb.insertAdjacentHTML('beforeend', `<tr data-k="${k}"><td class="nw">${dg(k + 1)}</td><td><input type="text" class="numi psA" value="0" inputmode="decimal"></td><td>${dpInput(dn2iso(todayDn()), 'class="psD"')}</td><td><select class="psP">${Object.keys(PAY_PRIO).map(p => `<option value="${p}">${PAY_PRIO[p][0]}</option>`).join('')}</select></td><td class="nw"><button class="ib" data-act="pay.srow" data-d="-1">${ic('x', 13)}</button></td></tr>`);
    } else { const tr = el.closest('tr'); if (tr && tb.rows.length > 1) tr.remove(); }
    [...tb.rows].forEach((tr, i) => { tr.cells[0].textContent = dg(i + 1); });
    paySum();
  };
  ACT['pay.splitgo'] = el => {
    const q = payQ(el.dataset.id); if (!q) return; const t = $('#psT'); if (!t) return;
    const old = pschOf(q), rows = [...t.tBodies[0].rows].map((tr, k) => ({
      i: (old[k] && old[k].i) || 'l' + (k + 1) + uid().slice(0, 3),
      amt: Math.round(+drNum(tr.querySelector('.psA').value) || 0),
      date: ((tr.querySelector('.psD') || {}).dataset || {}).v || '',
      prio: (tr.querySelector('.psP') || {}).value || 'n',
      hold: old[k] ? old[k].hold : null
    })).filter(x => x.amt > 0);
    if (!rows.length) return toast('دست‌کم یک قسمت با مبلغ لازم است', 'bad');
    const sum = rows.reduce((a, x) => a + x.amt, 0), want = r0(q.amt);
    if (Math.abs(sum - want) > 0.5) return toast(`جمع قسمت‌ها ${money(sum)} است و باید ${money(want)} باشد`, 'bad');
    /* قسمتی که پرداخت شده نباید کمتر از پرداختی‌اش شود */
    for (const x of rows) { const p = payLinePaid(q, x.i); if (p > x.amt + 0.5) return toast(`قسمتی که ${money(p)} از آن پرداخت شده، کمتر از آن نمی‌شود`, 'bad'); }
    rows.forEach(x => { if (!x.hold) delete x.hold; });
    q.sch = rows;
    closeModal(); commit(); toast('برنامه‌ی پرداخت ثبت شد', 'ok');
    try { if (S.wf && S.wf.pk && S.modals && S.modals.length) setModal(wfPanelHtml(S.wf.pk)); } catch (e) { }
  };
  const payLinePaid = (q, i) => payListOf(q).filter(x => x.line === i).reduce((a, x) => a + r0(x.amt), 0);

  /* ---------- مسدودسازی و آزادسازی یک قسمت ---------- */
  ACT['pay.hold'] = async el => {
    const q = payQ(el.dataset.id); if (!q || payRO()) return;
    const L = pschReal(q).find(x => x.i === el.dataset.i); if (!L) return;
    const why = await reasonDlg('چرا فعلاً پرداخت نشود؟ (در سابقه می‌ماند)', { ok: 'ثبت', label: 'دلیل' });
    if (!why) return;
    const d = await payDateDlg(L.date);
    if (!d) return;
    L.hold = { why, by: S.db.uid, at: Date.now() }; L.date = d;
    commit(); toast('این قسمت مسدود شد و در تاریخ بازبینی دوباره می‌آید', 'ok');
    try { if (S.wf && S.wf.pk && S.modals && S.modals.length) setModal(wfPanelHtml(S.wf.pk)); } catch (e) { }
  };
  ACT['pay.unhold'] = el => {
    const q = payQ(el.dataset.id); if (!q || payRO()) return;
    const L = pschReal(q).find(x => x.i === el.dataset.i); if (!L) return;
    delete L.hold; commit(); toast('مسدودی برداشته شد', 'ok');
    try { if (S.wf && S.wf.pk && S.modals && S.modals.length) setModal(wfPanelHtml(S.wf.pk)); } catch (e) { }
  };
  ACT['pay.lndel'] = el => {
    const q = payQ(el.dataset.id); if (!q || payRO()) return;
    const L = pschReal(q); if (L.length < 2) return;
    const k = L.findIndex(x => x.i === el.dataset.i); if (k < 0) return;
    if (payLinePaid(q, L[k].i) > 0.5) return toast('قسمتی که پرداختی دارد حذف نمی‌شود', 'bad');
    const amt = r0(L[k].amt); L.splice(k, 1);
    L[L.length - 1].amt = r0(L[L.length - 1].amt) + amt;
    commit(); toast('قسمت حذف شد و مبلغش به قسمت آخر رفت', 'ok');
    try { if (S.wf && S.wf.pk && S.modals && S.modals.length) setModal(wfPanelHtml(S.wf.pk)); } catch (e) { }
  };

  /* پنجره‌ی کوچک گرفتن تاریخ */
  function payDateDlg(cur) {
    return new Promise(res => {
      modal({
        title: 'تاریخ بازبینی', cls: 'sm',
        body: fld('در چه تاریخی دوباره درباره‌ی این مبلغ تصمیم گرفته شود؟', dpInput(cur || dn2iso(todayDn() + 30), 'id="phD"'))
          + '<p class="hint mt4">سر این تاریخ، این قسمت خودش در کارتابل تصمیم‌گیرنده بالا می‌آید.</p>',
        foot: `<button class="btn" data-act="pay.dcx">انصراف</button><button class="btn pri" data-act="pay.dok">ثبت</button>`
      });
      ACT['pay.dok'] = () => { const v = ($('#phD') || {}).dataset ? $('#phD').dataset.v : ''; closeModal(); res(v || ''); };
      ACT['pay.dcx'] = () => { closeModal(); res(''); };
    });
  }

  /* ---------- نمایش برنامه در صفحه‌ی درخواست‌های پرداخت ---------- */
  try {
    const r0v = VIEWS.prq.render;
    VIEWS.prq.render = function () {
      let h = r0v.apply(this, arguments);
      try {
        const q = (prqL() || []).find(x => x.id === S.ui.prqOpen);
        if (!q) return h;
        const L = pschOf(q);
        if (L.length < 2 && !L.some(x => x.hold) && payListOf(q).length < 2) return h;
        const blk = `<div class="sheet mt12"><div class="sh"><h3>برنامه‌ی پرداخت</h3><span class="xs mut">پرداخت‌شده ${money(payPaid(q))} از ${money(q.amt)}</span></div><div class="sb">${pschTbl(q, false)}</div></div>`;
        const k = h.lastIndexOf('<div class="row gap8">');
        h = k > 0 ? h.slice(0, k) + blk + h.slice(k) : h + blk;
      } catch (e) { errLog(e, 'payV2'); }
      return h;
    };
  } catch (e) { errLog(e, 'payV3'); }
})();

/* ====================================================================
   بخش سوم — دسته‌ی پرداخت: آخرین ایست پیش از بانک
   سررسید یعنی «اجازه‌ی ورود به صف»، نه «دستور پرداخت». هیچ پولی خودکار
   حرکت نمی‌کند: مالی دسته می‌سازد، موجودی را می‌سنجد، و آنچه را جا
   می‌شود تأیید می‌کند. بقیه در فهرست استثنا با دلیل می‌ماند و دور بعد
   برمی‌گردد — مثل فاز پیشنهاد در اجرای پرداخت SAP.
   ==================================================================== */
(function () {
  if (typeof pschOf !== 'function' || !VIEWS || !VIEWS.prq) return;
  const r0 = v => Math.round(+v || 0);
  const batL = () => (S.P.pbat = Array.isArray(S.P.pbat) ? S.P.pbat : []);

  /* ---------- حساب‌های بانکی و موجودی‌شان از دفتر کل ---------- */
  function payBanks() {
    const out = [];
    try {
      const A = akOf(akP()); if (!A) return out;
      const D = (typeof akDetList === 'function' ? akDetList() : []).filter(d => d.t === 'bank');
      if (!D.length) return out;
      const bal = new Map();
      try {
        const E = (akLedger() || {}).E || [];
        E.forEach(e => (e.L || []).forEach(l => {
          const k = l.d1; if (!k) return;
          bal.set(k, (bal.get(k) || 0) + ((+l.dr || 0) - (+l.cr || 0)));
        }));
      } catch (e) { errLog(e, 'payBk1'); }
      D.forEach(d => out.push({ id: d.id, n: d.n, bal: Math.round(bal.get(d.id) || 0), gl: bal.has(d.id) }));
    } catch (e) { errLog(e, 'payBk'); }
    return out;
  }

  /* ---------- خط‌های آماده‌ی پرداخت در این پروژه ---------- */
  function payDueLines() {
    const out = [];
    try {
      prqL().filter(q => !q.cx && prqState(q) === 'apr').forEach(q => {
        pschOf(q).forEach(L => {
          const left = payLineLeft(q, L); if (left <= 0.5) return;
          const d = L.date ? iso2dn(L.date) : null, t = todayDn();
          out.push({
            q, i: L.i, amt: left, date: L.date || '', prio: L.prio || 'n',
            hold: L.hold || null, late: d != null && d < t, soon: d != null && d > t,
            ok: !L.hold && (d == null || d <= t)
          });
        });
      });
    } catch (e) { errLog(e, 'payDue'); }
    const RK = { u: 0, n: 1, d: 2 };
    out.sort((a, b) => (b.late ? 1 : 0) - (a.late ? 1 : 0) || (RK[a.prio] - RK[b.prio]) || String(a.date).localeCompare(String(b.date)));
    return out;
  }

  /* ---------- جلوگیری از دوبار ثبت هزینه ----------
     هزینه‌ی صورت‌وضعیت یک بار و در تأیید نهایی ثبت می‌شود (ردیف تعهدی).
     اگر پرداخت هم ردیف هزینه بسازد، همان کارکرد دو بار در هزینه‌ی پروژه
     می‌نشیند. پس وقتی ردیف تعهدی هست، پرداخت فقط بدهی را تسویه می‌کند.
     صورت‌وضعیت‌های قدیمی که ردیف تعهدی ندارند، ردیف پرداخت را نگه می‌دارند
     تا هزینه‌شان اصلاً از قلم نیفتد. */
  function payHasAcr(sstId) {
    try { const o = rsSo(sstId); if (!o) return false; return !!(o.acr || (S.P.costs || []).some(c => c.id === 'sst_' + o.id)); } catch (e) { return false; }
  }
  function payDedupeCost(q) {
    try {
      if (!q || !q.sst || !q.paid || !q.paid.cost) return false;
      if (!payHasAcr(q.sst)) return false;
      S.P.costs = (S.P.costs || []).filter(c => c.id !== q.paid.cost);
      const o = rsSo(q.sst); if (o && o.paid && o.paid.cost === q.paid.cost) delete o.paid.cost;
      delete q.paid.cost;
      return true;
    } catch (e) { errLog(e, 'payDd'); return false; }
  }
  {
    const g0 = ACT['prq.paygo'];
    ACT['prq.paygo'] = async function (el) {
      const q = prqL().find(x => x.id === el.dataset.id);
      const r = await g0.apply(this, arguments);
      try { if (payDedupeCost(q)) commit({ quiet: true }); } catch (e) { errLog(e, 'payDd2'); }
      return r;
    };
  }
  window.payHasAcr = payHasAcr;

  /* ---------- ثبت یک پرداخت: ردیف هزینه + سند پرداخت ---------- */
  function payPost(q, amt, o) {
    const m = q.cmt ? cmtL().find(x => x.id === q.cmt) : null;
    const l = m && m.cbs ? cbsL().find(x => x.id === m.cbs) : null;
    const po = q.po && typeof poOf === 'function' ? poOf(q.po) : null;
    const cat = l ? l.cat : m && m.type === 'sc' ? 'پیمانکار فرعی' : q.sst || q.sb ? 'پیمانکاران جزء' : m && m.type === 'svc' ? 'خدمات' : 'مواد و تجهیزات';
    /* صورت‌وضعیتی که هزینه‌اش در تأیید نهایی ثبت شده، ردیف هزینه‌ی تازه نمی‌سازد */
    const skipCost = !!(q.sst && payHasAcr(q.sst));
    const c = skipCost ? null : costRec({
      id: 'cp' + uid().slice(0, 6), date: o.date, item: '', cat,
      desc: `${q.no || ''} — ${q.note || (po ? 'سفارش ' + (po.no || '') : m ? (CMT_T[m.type] || '') + ' ' + (m.no || '') : '')}`.trim(),
      vendor: vndName(q.vid, q.payee), ref: o.ref, arch: o.arch || '', amount: r0(amt),
      src: q.sst || q.sb ? 'sst' : 'prq', cc: 'd', prq: q.id
    }, q.cur);
    if (c) {
      S.P.fin = S.P.fin || {}; S.P.fin.cats = S.P.fin.cats || [];
      if (!S.P.fin.cats.includes(cat)) S.P.fin.cats.push(cat);
      S.P.costs = S.P.costs || []; S.P.costs.push(c);
    }
    const p = payRegister(q, { line: o.line, amt: r0(amt), date: o.date, ref: o.ref, bank: o.bank || '', bat: o.bat || '', cost: c ? c.id : '', pv: o.pv || '' });
    if (q.kid) { const k = cmtL().find(x => x.id === q.kid); if (k) k.st = 'closed'; }
    return p;
  }

  /* ---------- شماره‌ی سند پرداخت: سری پیوسته، بدون جای خالی ---------- */
  function payNextPv() {
    const yr = (dn2j(todayDn()) || [1405])[0];
    let mx = 0;
    prqL().forEach(q => payListOf(q).forEach(p => {
      const m = String(p.pv || '').match(new RegExp('^PV-' + yr + '-(\\d+)$'));
      if (m) mx = Math.max(mx, +m[1]);
    }));
    return 'PV-' + yr + '-' + String(mx + 1).padStart(4, '0');
  }

  /* ---------- سازنده‌ی دسته ---------- */
  ACT['pay.bat'] = () => {
    if (!p2pEd()) return toast('ساخت دسته‌ی پرداخت با مالی است', 'bad');
    const D = payDueLines().filter(x => x.ok);
    if (!D.length) return toast('خط پرداخت آماده‌ای نیست (آزادشده و سررسیدرسیده)', 'bad');
    const B = payBanks();
    S.ui.pbat = { sel: D.map((_, k) => k), bank: B.length ? B[0].id : '', man: '', D, B };
    modal({ title: 'دسته‌ی پرداخت', cls: 'wide', body: payBatBody(), foot: payBatFoot() });
  };
  function payBatSt() { return S.ui.pbat || { sel: [], D: [], B: [] }; }
  function payBatBal() {
    const X = payBatSt(), b = (X.B || []).find(x => x.id === X.bank);
    const man = +drNum(X.man || '') || 0;
    return { bank: b, bal: man > 0 ? man : (b ? b.bal : 0), man: man > 0, has: !!b || man > 0 };
  }
  function payBatBody() {
    const X = payBatSt(), D = X.D || [], sel = new Set(X.sel || []);
    const bal = payBatBal(), sum = D.filter((_, k) => sel.has(k)).reduce((a, x) => a + r0(x.amt), 0);
    const left = bal.bal - sum, over = bal.has && left < 0;
    const bankSel = (X.B || []).length
      ? `<select id="pbBank" data-ch="pay.batb">${X.B.map(b => `<option value="${esc(b.id)}" ${X.bank === b.id ? 'selected' : ''}>${esc(b.n)} — موجودی ${money(b.bal)}</option>`).join('')}</select>`
      : `<span class="sm mut">حساب بانکی در دفاتر تعریف نشده؛ موجودی را دستی بنویسید.</span>`;
    const head = `<div class="grid g3 mb8">${fld('حساب بانکی', bankSel)}`
      + fld('موجودی قابل استفاده', `<input type="text" class="numi" id="pbMan" inputmode="decimal" value="${X.man || ''}" placeholder="${bal.bank ? fmtN(bal.bank.bal, 0) : 'مبلغ'}" data-ch="pay.batm">`, bal.man ? 'دستی وارد شده' : (bal.bank && bal.bank.gl ? 'از دفتر کل' : 'بدون گردش در دفاتر'))
      + fld('تاریخ پرداخت', dpInput(dn2iso(todayDn()), 'id="pbD"')) + `</div>`;
    const unk = !bal.has;
    const bar = `<div class="banner mb8" style="border-inline-start-color:var(--${over || unk ? (unk ? 'warn' : 'bad') : 'ok'})">${ic(over || unk ? 'warn' : 'check', 16)}<div>`
      + (unk
        ? `جمع انتخاب‌شده <b>${money(sum)}</b> — <b>موجودی مشخص نیست</b><div class="sm">موجودی قابل استفاده را بنویسید (یا حساب بانکی را انتخاب کنید) تا پیش از ارسال به بانک کنترل شود.</div>`
        : `جمع انتخاب‌شده <b>${money(sum)}</b> از موجودی <b>${money(bal.bal)}</b> — باقی‌مانده <b class="${over ? 'bad' : ''}">${money(left)}</b>`
          + (over ? '<div class="sm">از موجودی بیشتر است؛ چند قسمت را بردارید تا بتوانید تأیید کنید.</div>' : ''))
      + `</div></div>`;
    const rows = D.map((x, k) => {
      const st = x.late ? '<span class="chip warn"><i></i>سررسید گذشته</span>' : '';
      return `<tr class="${sel.has(k) ? '' : 'mut'}"><td><label class="chk"><input type="checkbox" data-ch="pay.batx" data-k="${k}" ${sel.has(k) ? 'checked' : ''}></label></td>`
        + `<td class="sm">${esc(x.q.no || '')}</td><td>${esc(vndName(x.q.vid, x.q.payee) || '—')}</td>`
        + `<td class="sm">${esc(x.q.note || '')}</td>`
        + `<td class="nw">${x.date ? fmtIso(x.date) : '—'} ${st}</td>`
        + `<td class="sm">${(PAY_PRIO[x.prio] || PAY_PRIO.n)[0]}</td><td class="n"><b>${money(x.amt)}</b></td></tr>`;
    }).join('');
    const exc = D.filter((_, k) => !sel.has(k));
    const excB = exc.length ? `<div class="sheet mt8"><div class="sh"><h3 class="sm">کنارگذاشته‌ها (${dg(exc.length)}) — با دلیل «کسری موجودی» ثبت می‌شوند و دور بعد برمی‌گردند</h3></div><div class="sb p0">`
      + xT([['درخواست'], ['گیرنده'], ['مبلغ', 1]], exc.map(x => `<tr><td class="sm">${esc(x.q.no || '')}</td><td>${esc(vndName(x.q.vid, x.q.payee) || '—')}</td><td class="n">${money(x.amt)}</td></tr>`)) + `</div></div>` : '';
    return head + bar
      + xT([['', 0, 'width:34px'], ['درخواست', 0, 'width:90px'], ['گیرنده'], ['بابت'], ['سررسید', 0, 'width:150px'], ['اولویت', 0, 'width:80px'], ['مبلغ', 1]], rows)
      + excB
      + `<p class="hint mt8">تا این لحظه هیچ پولی حرکت نکرده است. با «تأیید دسته»، برای هر قسمت یک سند پرداخت شماره‌دار صادر و ردیف هزینه با ارجاع به درخواست ساخته می‌شود.</p>`;
  }
  function payBatFoot() {
    const X = payBatSt(), sel = new Set(X.sel || []), D = X.D || [];
    const bal = payBatBal(), sum = D.filter((_, k) => sel.has(k)).reduce((a, x) => a + r0(x.amt), 0);
    const over = bal.has && bal.bal - sum < 0, none = !sum, unk = !bal.has;
    return `<button class="btn" data-act="modal.close">انصراف</button>`
      + `<button class="btn pri" data-act="pay.batgo" ${over || none || unk ? 'disabled' : ''} title="${unk ? 'اول موجودی قابل استفاده را بنویسید' : over ? 'جمع از موجودی بیشتر است' : ''}">${ic('check', 15)} تأیید دسته و صدور اسناد (${money(sum)})</button>`;
  }
  function payBatRe() { try { setModal(payBatBody(), payBatFoot()); } catch (e) { setModal(payBatBody()); } }
  CHG['pay.batx'] = el => {
    const X = payBatSt(), k = +el.dataset.k, s = new Set(X.sel || []);
    if (el.checked) s.add(k); else s.delete(k);
    X.sel = [...s]; payBatRe();
  };
  CHG['pay.batb'] = el => { payBatSt().bank = el.value; payBatRe(); };
  CHG['pay.batm'] = el => { payBatSt().man = el.value; payBatRe(); };

  ACT['pay.batgo'] = async el => {
    const X = payBatSt(), sel = new Set(X.sel || []), D = X.D || [];
    const pick = D.filter((_, k) => sel.has(k)); if (!pick.length) return;
    const bal = payBatBal(), sum = pick.reduce((a, x) => a + r0(x.amt), 0);
    if (!bal.has) return toast('اول موجودی قابل استفاده را بنویسید', 'bad');
    if (bal.bal - sum < 0) return toast('جمع انتخاب‌شده از موجودی بیشتر است', 'bad');
    const d = ($('#pbD') || {}).dataset ? $('#pbD').dataset.v : dn2iso(todayDn());
    if (!d) return toast('تاریخ پرداخت را وارد کنید', 'bad');
    const ref = await reasonDlg(`شماره‌ی سند یا پیگیری بانکی این دسته (${dg(pick.length)} پرداخت، ${money(sum)})`, { ok: 'ثبت دسته', label: 'شماره‌ی سند بانکی' });
    if (!ref) return;
    const bid = 'pb' + uid().slice(0, 6), bankN = bal.bank ? bal.bank.n : '';
    const done = [], exc = D.filter((_, k) => !sel.has(k)).map(x => ({ q: x.q.id, i: x.i, amt: r0(x.amt), why: 'کسری موجودی' }));
    pick.forEach(x => {
      const pv = payNextPv();
      try { payPost(x.q, x.amt, { date: d, ref, line: x.i, bank: bid, bat: bid, pv }); done.push({ q: x.q.id, i: x.i, amt: r0(x.amt), pv }); }
      catch (e) { errLog(e, 'payPost'); }
    });
    batL().push({ id: bid, date: d, ref, bank: X.bank || '', bankN, bal: bal.bal, lines: done, exc, by: S.db.uid, at: Date.now() });
    closeModal(); commit();
    toast(`${dg(done.length)} پرداخت ثبت شد${exc.length ? ` — ${dg(exc.length)} قسمت با «کسری موجودی» برای دور بعد ماند` : ''}`, 'ok');
  };

  /* ---------- دکمه و خلاصه در صفحه‌ی درخواست‌های پرداخت ---------- */
  {
    const v0 = VIEWS.prq.render;
    VIEWS.prq.render = function () {
      let h = v0.apply(this, arguments);
      try {
        if (needProject() || !S.P) return h;
        const D = payDueLines(), ok = D.filter(x => x.ok), late = ok.filter(x => x.late), hold = D.filter(x => x.hold);
        const bar = `<div class="row gap6 mb8" style="flex-wrap:wrap;align-items:center">`
          + (p2pEd() ? `<button class="btn pri sm" data-act="pay.bat" ${ok.length ? '' : 'disabled'}>${ic('money', 15)} دسته‌ی پرداخت (${dg(ok.length)} قسمت آماده)</button>` : '')
          + (ok.length ? `<span class="sm">جمع آماده‌ی پرداخت: <b>${money(ok.reduce((a, x) => a + x.amt, 0))}</b></span>` : '')
          + (late.length ? `<span class="chip warn"><i></i>${dg(late.length)} قسمت سررسید گذشته</span>` : '')
          + (hold.length ? `<span class="chip late"><i></i>${dg(hold.length)} قسمت مسدود</span>` : '')
          + `</div>`;
        const k = h.indexOf('<div class="row gap4 mb8">');
        h = k > 0 ? h.slice(0, k) + bar + h.slice(k) : h;
      } catch (e) { errLog(e, 'payBar'); }
      return h;
    };
  }
  window.payBanks = payBanks; window.payDueLines = payDueLines; window.payPost = payPost; window.payNextPv = payNextPv;
})();

/* ====================================================================
   بخش چهارم — اسناد پرداخت
   دو سند، دو لحظه، دو شماره:
     دستور پرداخت  PO-۱۴۰۵-nnnn  لحظه‌ی تصویب   «این مبلغ پرداخت شود»
     سند پرداخت    PV-۱۴۰۵-nnnn  لحظه‌ی خروج پول  بانک و شماره‌ی پیگیری
   یک دستور با یک یا چند سند تسویه می‌شود، یا اصلاً اجرا نشود. وضعیتش
   «باز / جزئی / تسویه‌شده / لغو» است — نه پسوند روی شماره، چون شماره‌ی
   سند صادرشده را نمی‌شود عوض کرد و «نهایی» را موقع صدور نمی‌دانیم.
   ==================================================================== */
(function () {
  if (typeof pschOf !== 'function' || typeof drPrintHtml !== 'function') return;
  const r0 = v => Math.round(+v || 0);
  const yrOf = () => (dn2j(todayDn()) || [1405])[0];

  /* ---------- شماره‌ی دستور پرداخت: سری پیوسته ---------- */
  function payNextPo() {
    const yr = yrOf(); let mx = 0;
    prqL().forEach(q => { const m = String(q.pono || '').match(new RegExp('^PO-' + yr + '-(\\d+)$')); if (m) mx = Math.max(mx, +m[1]); });
    return 'PO-' + yr + '-' + String(mx + 1).padStart(4, '0');
  }
  function payIssuePo(q) {
    try {
      if (!q || q.cx || q.pono) return false;
      if (prqState(q) !== 'apr' && prqState(q) !== 'paid') return false;
      q.pono = payNextPo(); q.poAt = Date.now(); q.poBy = S.db.uid;
      return true;
    } catch (e) { errLog(e, 'payPo'); return false; }
  }
  /* وضعیت دستور پرداخت */
  function payPoSt(q) {
    if (q.cx) return ['cx', 'لغو', 'late'];
    const p = payPaid(q), a = r0(q.amt);
    if (p <= 0.5) return ['open', 'باز — هنوز پرداخت نشده', 'warn'];
    if (p < a - 0.5) return ['part', `جزئی — ${money(p)} از ${money(a)}`, 'prog'];
    return ['done', 'تسویه‌شده', 'done'];
  }

  /* شماره‌ی دستور هنگام تکمیل تأیید صادر شود */
  {
    const d0 = ACT['wf.do'];
    ACT['wf.do'] = async function (el) {
      const r = await d0.apply(this, arguments);
      try {
        const sub = S.wf.subs.get(el.dataset.k);
        if (sub && sub.type === 'pay' && el.dataset.a === 'ok') {
          const q = WF_SUBJ.pay.get(sub.ref);
          if (q && payIssuePo(q)) { commit({ quiet: true }); toast('دستور پرداخت ' + q.pono + ' صادر شد', 'ok'); }
        }
      } catch (e) { errLog(e, 'payPo2'); }
      return r;
    };
  }

  /* ---------- برگه‌ی دستور پرداخت ---------- */
  const PAYKV_CSS = `.rpt .paykv th{width:22%;background:var(--bg2,#f3f4f6);font-weight:600;text-align:start;padding:5px 8px}
.rpt .paykv td{padding:5px 8px}`;
  try { const st = document.createElement('style'); st.textContent = PAYKV_CSS; document.head.appendChild(st); } catch (e) { }

  function payPoDoc(q) {
    const st = payPoSt(q), L = pschOf(q), own = payOwner(q), C = (S.P.info || {});
    const sub = (() => { try { return S.wf.subs.get(wfSafe(S.P.id + '~' + q.id)); } catch (e) { return null; } })();
    const chain = (() => {
      try {
        if (!sub) return '';
        const W = wfState(sub), by = new Map((W.steps || []).map(x => [x.s.id, x]));
        return (sub.steps || []).filter(s => !s.skip).map(s => {
          const x = by.get(s.id), ok = x && x.st === 'ok' ? (x.ok || []) : [];
          const who = ok.length ? wfWho([...new Set(ok.map(o => o.a.by))]) : (x && x.st === 'ovr' ? 'عبور توسط مدیر' : '—');
          const at = ok.length ? wfDt(ok[0].a.at) : '—';
          return `<tr><td>${esc(s.n || '')}</td><td>${who}</td><td class="nw">${at}</td></tr>`;
        }).join('');
      } catch (e) { errLog(e, 'payCh'); return ''; }
    })();
    const rows = L.map((x, k) => `<tr><td>${dg(k + 1)}</td><td class="n">${money(x.amt)}</td><td>${x.date ? fmtIso(x.date) : '—'}</td>`
      + `<td>${(PAY_PRIO[x.prio || 'n'] || PAY_PRIO.n)[0]}</td><td>${x.hold ? 'مسدود — ' + esc(x.hold.why || '') : (payLineLeft(q, x) <= 0.5 ? 'پرداخت‌شده' : 'در انتظار')}</td></tr>`).join('');
    const P = payListOf(q);
    const pays = P.length ? `<h3 class="dr-sec">پرداخت‌های انجام‌شده</h3>` + xT([['سند پرداخت'], ['تاریخ'], ['شماره‌ی بانکی'], ['مبلغ', 1]],
      P.map(p => `<tr><td>${esc(p.pv || '—')}</td><td>${p.date ? fmtIso(p.date) : '—'}</td><td>${esc(p.ref || '—')}</td><td class="n">${money(p.amt)}</td></tr>`).join('')) : '';
    return `<div class="dr-h"><div><h1>دستور پرداخت</h1><div class="sm">${esc(C.name || '')}</div></div>`
      + `<div class="dr-no"><b>${esc(q.pono || '—')}</b><div class="sm">${q.poAt ? fmtD(ts2dn(q.poAt)) : ''}</div></div></div>`
      + `<table class="tbl dense paykv" style="width:100%;table-layout:fixed"><tr><th>ذی‌نفع</th><td>${esc(vndName(q.vid, q.payee) || '—')}</td><th>بابت</th><td>${esc(q.note || own.srcN)}</td></tr>`
      + `<tr><th>مبلغ کل</th><td class="n"><b>${money(q.amt)}</b> ${esc(curL(q.cur))}</td><th>وضعیت</th><td>${esc(st[1])}</td></tr>`
      + (q.sinv ? `<tr><th>فاکتور</th><td>${esc(q.sinv.no || '')}</td><th>تاریخ فاکتور</th><td>${q.sinv.date ? fmtIso(q.sinv.date) : '—'}</td></tr>` : '')
      + `</table>`
      + `<h3 class="dr-sec">برنامه‌ی پرداخت${L.length > 1 ? ` — ${dg(L.length)} قسمت` : ''}</h3>`
      + xT([['#', 0, 'width:30px'], ['مبلغ', 1], ['سررسید'], ['اولویت'], ['وضعیت']], rows)
      + pays
      + (chain ? `<h3 class="dr-sec">زنجیره‌ی تأیید</h3>` + xT([['مرحله'], ['تأییدکننده'], ['تاریخ']], chain) : '')
      + `<p class="hint">این دستور تا تسویه‌ی کامل باز می‌ماند. هر پرداخت سند جداگانه‌ی خودش را دارد.</p>`;
  }
  ACT['pay.poprint'] = el => {
    const q = (prqL() || []).find(x => x.id === el.dataset.id); if (!q) return;
    if (!q.pono && payIssuePo(q)) commit({ quiet: true });
    drPrintHtml(payPoDoc(q), 'دستور پرداخت ' + (q.pono || ''));
  };

  /* ---------- برگه‌ی سند پرداخت ---------- */
  function payPvDoc(q, p) {
    const C = (S.P.info || {}), L = pschOf(q), k = L.findIndex(x => x.i === p.line);
    const after = r0(q.amt) - payPaid(q);
    return `<div class="dr-h"><div><h1>سند پرداخت</h1><div class="sm">${esc(C.name || '')}</div></div>`
      + `<div class="dr-no"><b>${esc(p.pv || '—')}</b><div class="sm">${p.date ? fmtIso(p.date) : ''}</div></div></div>`
      + `<table class="tbl dense paykv" style="width:100%;table-layout:fixed"><tr><th>ذی‌نفع</th><td>${esc(vndName(q.vid, q.payee) || '—')}</td><th>مبلغ</th><td class="n"><b>${money(p.amt)}</b> ${esc(curL(q.cur))}</td></tr>`
      + `<tr><th>دستور پرداخت</th><td>${esc(q.pono || q.no || '—')}</td><th>بابت</th><td>${esc(q.note || '')}</td></tr>`
      + `<tr><th>شماره‌ی سند بانکی</th><td>${esc(p.ref || '—')}</td><th>تاریخ</th><td>${p.date ? fmtIso(p.date) : '—'}</td></tr></table>`
      + `<p class="mt8">${k >= 0 && L.length > 1 ? `این پرداخت <b>قسمت ${dg(k + 1)} از ${dg(L.length)}</b> دستور پرداخت ${esc(q.pono || '')} است. ` : ''}`
      + (after <= 0.5 ? `پس از این پرداخت <b>مانده‌ای نیست و این دستور تسویه شد</b>.` : `پس از این پرداخت <b>${money(after)}</b> از این دستور باقی می‌ماند.`) + `</p>`
      + `<table class="tbl" style="width:100%;margin-top:16mm;table-layout:fixed"><tr>`
      + ['تهیه‌کننده', 'تأییدکننده', 'دریافت‌کننده'].map(t => `<td style="height:22mm;vertical-align:top;text-align:center">${t}</td>`).join('')
      + `</tr></table>`;
  }
  ACT['pay.pvprint'] = el => {
    const q = (prqL() || []).find(x => x.id === el.dataset.id); if (!q) return;
    const p = payListOf(q).find(x => x.id === el.dataset.p || x.pv === el.dataset.p); if (!p) return;
    drPrintHtml(payPvDoc(q, p), 'سند پرداخت ' + (p.pv || ''));
  };

  /* ---------- نمایش اسناد در صفحه‌ی درخواست پرداخت ---------- */
  {
    const v0 = VIEWS.prq.render;
    VIEWS.prq.render = function () {
      let h = v0.apply(this, arguments);
      try {
        const q = (prqL() || []).find(x => x.id === S.ui.prqOpen); if (!q) return h;
        const st = payPoSt(q), P = payListOf(q);
        if (!q.pono && !P.length) return h;
        const rows = P.map(p => `<tr><td><b>${esc(p.pv || '—')}</b></td><td class="nw">${p.date ? fmtIso(p.date) : '—'}</td>`
          + `<td class="sm">${esc(p.ref || '')}</td><td class="n">${money(p.amt)}</td>`
          + `<td class="nw"><button class="btn sm" data-act="pay.pvprint" data-id="${q.id}" data-p="${esc(p.id || p.pv)}">${ic('print', 13)} چاپ</button></td></tr>`).join('');
        const blk = `<div class="sheet mt12"><div class="sh"><h3>اسناد پرداخت</h3><span class="chip ${st[2]}"><i></i>${esc(st[1])}</span></div><div class="sb">`
          + `<div class="row gap6 mb8" style="align-items:center;flex-wrap:wrap">`
          + `<span class="sm">دستور پرداخت: <b>${esc(q.pono || 'هنوز صادر نشده')}</b></span>`
          + (q.pono ? `<button class="btn sm" data-act="pay.poprint" data-id="${q.id}">${ic('print', 14)} چاپ دستور پرداخت</button>` : '')
          + `</div>`
          + (P.length ? xT([['سند پرداخت', 0, 'width:130px'], ['تاریخ', 0, 'width:96px'], ['شماره‌ی بانکی'], ['مبلغ', 1], ['', 0, 'width:90px']], rows) : '<p class="hint" style="margin:0">هنوز پرداختی ثبت نشده است.</p>')
          + `</div></div>`;
        const k = h.lastIndexOf('<div class="row gap8">');
        h = k > 0 ? h.slice(0, k) + blk + h.slice(k) : h + blk;
      } catch (e) { errLog(e, 'payDoc'); }
      return h;
    };
  }
  window.payNextPo = payNextPo; window.payIssuePo = payIssuePo; window.payPoSt = payPoSt;
  window.payPoDoc = payPoDoc; window.payPvDoc = payPvDoc;
})();

/* ====================================================================
   بخش پنجم — پیش‌بینی نقدینگی و پیگیری سررسید گذشته
   وقتی برنامه‌ی پرداخت تاریخ‌دار شد، جمع‌زدنش پیش‌بینی می‌دهد: چند روز
   مانده و چقدر کم می‌آوریم. مشکل پیش از رسیدن دیده می‌شود، نه روز موعد.
   ==================================================================== */
(function () {
  if (typeof payDueLines !== 'function' || !VIEWS || !VIEWS.prq) return;
  const r0 = v => Math.round(+v || 0);
  const PAY_LATE_D = 7;                      /* پس از چند روز تأخیر، تعیین تکلیف بخواهد */

  /* همه‌ی قسمت‌های پرداخت‌نشده‌ی آینده و گذشته */
  function payPipe() {
    const out = [];
    try {
      prqL().filter(q => !q.cx && ['apr', 'sub'].includes(prqState(q))).forEach(q => {
        pschOf(q).forEach(L => {
          const left = payLineLeft(q, L); if (left <= 0.5) return;
          const d = L.date ? iso2dn(L.date) : null;
          out.push({ q, i: L.i, amt: left, dn: d, date: L.date || '', hold: L.hold || null, prio: L.prio || 'n', apr: prqState(q) === 'apr' });
        });
      });
    } catch (e) { errLog(e, 'payPipe'); }
    return out;
  }

  /* جمع تعهدها تا n روز آینده */
  function payForecast(days) {
    const P = payPipe(), t = todayDn(), to = t + (days || 30);
    const due = P.filter(x => x.dn != null && x.dn <= to), late = P.filter(x => x.dn != null && x.dn < t);
    const noD = P.filter(x => x.dn == null);
    return {
      days: days || 30, sum: due.reduce((a, x) => a + x.amt, 0),
      late: late.reduce((a, x) => a + x.amt, 0), lateN: late.length,
      hold: P.filter(x => x.hold).reduce((a, x) => a + x.amt, 0), holdN: P.filter(x => x.hold).length,
      noD: noD.reduce((a, x) => a + x.amt, 0), n: due.length, P
    };
  }
  /* موجودی قابل استفاده از دفاتر */
  const payBal = () => { try { return (payBanks() || []).reduce((a, b) => a + (+b.bal || 0), 0); } catch (e) { return 0; } };

  function payForecastHtml() {
    const F = payForecast(30); if (!F.P.length) return '';
    const bal = payBal(), gap = bal - F.sum, hasBal = bal > 0;
    const t = todayDn();
    /* نزدیک‌ترین سررسید که از موجودی رد می‌شود */
    let run = 0, dayGap = null;
    F.P.filter(x => x.dn != null).sort((a, b) => a.dn - b.dn).forEach(x => {
      run += x.amt; if (dayGap == null && hasBal && run > bal) dayGap = x.dn;
    });
    const warn = hasBal && gap < 0;
    const rows = (() => {
      const M = new Map();
      F.P.filter(x => x.dn != null).forEach(x => { const j = dn2j(x.dn), k = j[0] + '/' + String(j[1]).padStart(2, '0'); M.set(k, (M.get(k) || 0) + x.amt); });
      const ks = [...M.keys()].sort();
      let c = 0;
      return ks.map(k => { c += M.get(k); return `<tr><td>${dg(k)}</td><td class="n">${money(M.get(k))}</td><td class="n">${money(c)}</td><td class="n ${hasBal && c > bal ? 'bad' : ''}">${hasBal ? money(bal - c) : '—'}</td></tr>`; }).join('');
    })();
    return `<div class="sheet mt12"><div class="sh"><h3>پیش‌بینی نقدینگی</h3>`
      + `<span class="chip ${warn ? 'warn' : 'done'}"><i></i>${hasBal ? (warn ? `کسری ${money(-gap)}` : `کفایت موجودی`) : 'موجودی در دفاتر ثبت نشده'}</span></div><div class="sb">`
      + `<div class="grid g4 mb8">`
      + `<div><span class="xs mut">تعهد سررسیددار تا ۳۰ روز</span><div><b>${money(F.sum)}</b> <span class="xs mut">(${dg(F.n)} قسمت)</span></div></div>`
      + `<div><span class="xs mut">موجودی بانک‌ها (از دفاتر)</span><div><b>${hasBal ? money(bal) : '—'}</b></div></div>`
      + `<div><span class="xs mut">${warn ? 'کسری' : 'باقی‌مانده'}</span><div><b class="${warn ? 'bad' : ''}">${hasBal ? money(Math.abs(gap)) : '—'}</b>${dayGap != null ? ` <span class="xs mut">— ${dg(Math.max(0, dayGap - t))} روز مانده</span>` : ''}</div></div>`
      + `<div><span class="xs mut">سررسید گذشته</span><div><b class="${F.lateN ? 'bad' : ''}">${money(F.late)}</b> <span class="xs mut">(${dg(F.lateN)} قسمت)</span></div></div>`
      + `</div>`
      + xT([['ماه'], ['تعهد آن ماه', 1], ['جمع تجمعی', 1], ['موجودی پس از آن', 1]], rows)
      + (F.holdN ? `<p class="hint mt4">${dg(F.holdN)} قسمت به مبلغ ${money(F.hold)} مسدود است و تا تاریخ بازبینی‌اش وارد دسته‌ی پرداخت نمی‌شود.</p>` : '')
      + (F.noD ? `<p class="hint mt4">${money(F.noD)} بدون سررسید است و در این پیش‌بینی نیامده؛ برایش تاریخ بگذارید تا در برنامه دیده شود.</p>` : '')
      + `<p class="hint mt4">این جدول از خودِ برنامه‌ی پرداخت ساخته می‌شود. هیچ پرداختی سر تاریخ خودکار انجام نمی‌شود؛ تاریخ فقط یعنی «از این روز وارد صف می‌شود».</p>`
      + `</div></div>`;
  }

  /* نمایش در صفحه‌ی درخواست‌های پرداخت */
  {
    const v0 = VIEWS.prq.render;
    VIEWS.prq.render = function () {
      let h = v0.apply(this, arguments);
      try {
        if (needProject() || !S.P || S.ui.prqOpen) return h;
        h += payForecastHtml();
      } catch (e) { errLog(e, 'payFc'); }
      return h;
    };
  }

  /* ---------- سررسید گذشته در «تأییدها و پیگیری» ---------- */
  try {
    const a0 = apItems;
    window.apItems = function (force) {
      const base = a0.apply(this, arguments) || [];
      const mine = [];
      try {
        S.idx.projects.forEach(px => {
          pcWithP(px.id, () => {
            if (!S.P) return;
            const t = todayDn();
            prqL().filter(q => !q.cx && prqState(q) === 'apr').forEach(q => {
              pschOf(q).forEach(L => {
                if (payLineLeft(q, L) <= 0.5 || !L.date) return;
                const d = iso2dn(L.date), ln = t - d;
                if (L.hold ? d > t : ln < PAY_LATE_D) return;
                mine.push({
                  k: 'payln', px, key: 'payln~' + q.id + '~' + L.i, at: 0,
                  ti: (L.hold ? 'تعیین تکلیف مانده‌ی مسدود' : 'پرداخت سررسیدگذشته') + ' — ' + (q.pono || q.no || ''),
                  su: `${vndName(q.vid, q.payee) || ''} — ${money(payLineLeft(q, L))}${L.hold && L.hold.why ? ' — ' + L.hold.why : ''}`,
                  st: L.hold ? 'بازبینی مدیرعامل' : `${dg(ln)} روز تأخیر`,
                  act: 'prq.open', aid: q.id, late: ln
                });
              });
            });
          });
        });
      } catch (e) { errLog(e, 'payAp'); }
      return mine.length ? base.concat(mine) : base;
    };
  } catch (e) { errLog(e, 'payAp2'); }

  window.payForecast = payForecast; window.payPipe = payPipe; window.payForecastHtml = payForecastHtml;
})();

/* ====================================================================
   بخش ششم — تأیید گروهی آزادسازی در کارتابل
   امضای آزادسازی روی همه‌ی پرداخت‌ها لازم است، ولی اگر هر مبلغ کوچکی
   تک‌تک باز شود، امضا به مهر لاستیکی تبدیل می‌شود. پس زیر سقف الف
   می‌شود چند قسمت را یک‌جا امضا کرد، و بالای سقف هر کدام باید جدا
   باز شود — دقیقاً همان قاعده‌ی ماتریس اختیارات.
   ==================================================================== */
(function () {
  if (!VIEWS || !VIEWS.wfk || typeof wfMyPending !== 'function') return;
  const r0 = v => Math.round(+v || 0);

  /* پرداخت‌های منتظر من که زیر سقف الف‌اند */
  function payBulkL() {
    const out = [];
    try {
      const thA = +(((wfDef('pay') || {}).th || {}).A) || 0;
      wfMyPending().forEach(({ sub, W }) => {
        if (sub.type !== 'pay') return;
        const amt = +((sub.v || {}).amt) || 0;
        out.push({ sub, W, amt, big: !thA || amt >= thA, thA });
      });
    } catch (e) { errLog(e, 'payBk2'); }
    return out;
  }

  ACT['pay.bulk'] = () => {
    const L = payBulkL(), small = L.filter(x => !x.big);
    if (!L.length) return toast('پرداختی منتظر شما نیست', 'bad');
    const thA = L[0].thA;
    S.ui.pbulk = { sel: small.map((_, k) => k), L: small };
    const rows = small.map((x, k) => `<tr><td><label class="chk"><input type="checkbox" data-ch="pay.bx" data-k="${k}" checked></label></td>`
      + `<td class="sm">${esc((x.sub.v || {}).no || '')}</td><td>${esc((x.sub.v || {}).title || (x.sub.v || {}).payee || '—')}</td>`
      + `<td class="sm">${esc(((S.idx.projects || []).find(p => p.id === x.sub.pid) || {}).name || '')}</td><td class="n">${money(x.amt)}</td></tr>`).join('');
    const big = L.filter(x => x.big);
    modal({
      title: 'تأیید گروهی آزادسازی', cls: 'mid',
      body: (small.length ? `<p style="margin-top:0">این پرداخت‌ها زیر سقف الف${thA ? ` (${money(thA)})` : ''} هستند و می‌توانید یک‌جا امضا کنید. با امضا تأیید می‌کنید که <b>مانعی برای پرداخت نیست</b> — مبلغ قبلاً در رسیدگی تعیین شده است.</p>`
        + xT([['', 0, 'width:34px'], ['درخواست', 0, 'width:90px'], ['گیرنده'], ['پروژه'], ['مبلغ', 1]], rows)
        : `<p style="margin-top:0">پرداخت زیر سقفی برای تأیید گروهی نیست.</p>`)
        + (big.length ? `<div class="banner mt8">${ic('warn', 16)}<div>${dg(big.length)} پرداخت ${thA ? 'بالای سقف الف' : '(چون سقف الف تعیین نشده)'} هست که باید تک‌تک باز و بررسی شود: ${big.map(x => esc((x.sub.v || {}).no || '')).join('، ')}</div></div>` : '')
        + (small.length ? `<p class="hint mt8">امضای گروهی هم در سابقه‌ی هر درخواست با نام و تاریخ شما ثبت می‌شود.</p>` : ''),
      foot: `<button class="btn" data-act="modal.close">${small.length ? 'انصراف' : 'بستن'}</button>`
        + (small.length ? `<button class="btn pri" data-act="pay.bulkgo">${ic('check', 15)} امضای موارد انتخاب‌شده</button>` : '')
    });
  };
  CHG['pay.bx'] = el => {
    const X = S.ui.pbulk; if (!X) return; const k = +el.dataset.k, s = new Set(X.sel || []);
    if (el.checked) s.add(k); else s.delete(k); X.sel = [...s];
  };
  ACT['pay.bulkgo'] = async () => {
    const X = S.ui.pbulk; if (!X) return;
    const sel = new Set(X.sel || []), pick = (X.L || []).filter((_, k) => sel.has(k));
    if (!pick.length) return toast('موردی انتخاب نشده', 'bad');
    if (!(await confirmDlg(`آزادسازی ${dg(pick.length)} پرداخت به جمع ${money(pick.reduce((a, x) => a + x.amt, 0))} امضا شود؟`, { ok: 'امضا' }))) return;
    closeModal();
    let ok = 0, bad = 0;
    for (const x of pick) {
      try { await wfAct(x.sub, 'ok', 'امضای گروهی آزادسازی'); ok++; } catch (e) { bad++; errLog(e, 'payBg'); }
    }
    render();
    toast(`${dg(ok)} پرداخت امضا شد${bad ? ` — ${dg(bad)} مورد انجام نشد` : ''}`, bad ? 'bad' : 'ok');
  };

  /* دکمه در کارتابل */
  {
    const v0 = VIEWS.wfk.render;
    VIEWS.wfk.render = function () {
      let h = v0.apply(this, arguments);
      try {
        if ((S.ui.wf || {}).tab !== 'me') return h;
        const L = payBulkL(); if (!L.length) return h;
        const small = L.filter(x => !x.big).length;
        const btn = `<div class="row gap6 mb8" style="flex-wrap:wrap;align-items:center">`
          + `<button class="btn sm ${small ? 'pri' : ''}" data-act="pay.bulk">${ic('check', 15)} تأیید گروهی آزادسازی${small ? ` (${dg(small)})` : ''}</button>`
          + `<span class="xs mut">پرداخت‌های زیر سقف الف را یک‌جا امضا کنید؛ بالای سقف تک‌تک باز می‌شوند.</span></div>`;
        const k = h.indexOf('<div class="tabs mb12">');
        h = k > 0 ? h.slice(0, k) + btn + h.slice(k) : h;
      } catch (e) { errLog(e, 'payBulkV'); }
      return h;
    };
  }
  window.payBulkL = payBulkL;
})();

