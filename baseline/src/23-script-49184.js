
/* ====================================================================
   چاپ گزارش روزانه: پیوست عکس‌ها و «تنظیم چاپ»
   --------------------------------------------------------------------
   • عکس‌های گزارش، الحاقیه‌ها و رسیدگی کارفرما در صفحه‌های جدای «پیوست
     عکس‌ها» می‌آیند: هر صفحه ۴ عکس، کامل و بدون برش (عمودی تمام‌قد، افقی
     تمام‌عرض)، با شماره و زیرنویس منبع، تاریخ و بارگذارکننده. بالای هر
     صفحه شماره و تاریخ گزارش. در متن گزارش جای عکس‌ها یک خط ارجاع می‌آید.
   • «تنظیم چاپ»: پیش از چاپ یا دانلود، پیش‌نمایش با نام تهیه‌کننده،
     تأییدکننده، تاریخ‌ها و نام بارگذارکننده‌ی عکس‌ها؛ هر کدام و هر متن
     دیگری را می‌شود فقط برای همین نسخه عوض کرد. خود گزارش دست نمی‌خورد.
   ==================================================================== */
(function () {
  'use strict';
  if (typeof window.drRepHtml !== 'function') return;
  const PER = 4;
  const tsIso = t => (t ? dn2iso(ts2dn(t)) : '');

  /* منبع، تاریخ و بارگذارکننده‌ی هر عکس (بر پایه‌ی خودِ تصویر) */
  function meta(r) {
    const M = new Map(), put = (src, o) => { if (src && !M.has(src)) M.set(src, o); };
    (r.img || []).forEach(id => put(S.dr.img.get(r.by + '|' + id), { src: 'عکس‌های گزارش', who: r.by, d: r.date }));
    try {
      const X = window.DRX; if (X) { const v = X.view(r);
        (v.add || []).forEach((a, k) => (a.img || []).forEach(id => put(S.dr.img.get(a.up + '|' + id), { src: 'الحاقیه ' + dg(k + 1), who: a.cb || a.up, d: a.date || tsIso(a.c0 || a.at) })));
        (v.file || []).forEach(f => put(S.dr.img.get(f.up + '|' + f.id), { src: 'رسیدگی کارفرما', who: f.cb || f.up, d: tsIso(f.c0 || f.at) })); }
    } catch (e) { }
    return M;
  }

  const _rh = window.drRepHtml;
  window.drRepHtml = function (r) {
    const h0 = _rh.apply(this, arguments);
    try {
      if (!r) return h0; const M = meta(r), list = [];
      const h1 = h0.replace(/<div class="dr-pimgs">([\s\S]*?)<\/div>/g, (m, inner) => {
        const srcs = []; inner.replace(/<img[^>]*?src="([^"]+)"[^>]*>/g, (t, s) => { srcs.push(s); return t; });
        if (!srcs.length) return m;
        const nums = srcs.map(s => { list.push({ s, m: M.get(s) || {} }); return list.length; });
        return `<p class="dr-pref">${dg(srcs.length)} عکس — در «پیوست عکس‌ها»، ${nums.length > 1 ? `عکس‌های ${dg(nums[0])} تا ${dg(nums[nums.length - 1])}` : `عکس ${dg(nums[0])}`}</p>`;
      });
      if (!list.length) return h0;
      const pages = Math.ceil(list.length / PER), no = esc(drNo(r)), sub = `${esc(drUnitName(r.u))} — ${fmtD(iso2dn(r.date), 'long')}`;
      let ap = '';
      for (let p = 0; p < pages; p++) {
        const part = list.slice(p * PER, p * PER + PER);
        ap += `<div class="dr-ph-pg"><div class="dr-ph-hd"><b>پیوست عکس‌ها — گزارش ${no}</b><span>${sub}</span><span>صفحه‌ی ${dg(p + 1)} از ${dg(pages)}</span></div><div class="dr-ph-grid">${part.map((x, i) => {
          const n = p * PER + i + 1, m = x.m;
          return `<figure class="dr-ph"><div class="dr-ph-box"><img src="${x.s}" alt="عکس ${dg(n)}"></div><figcaption><b>عکس ${dg(n)}</b>${m.src ? ' — ' + esc(m.src) : ''}<span class="dr-ph-by">${m.d ? ` — <span data-pv="upd">${fmtD(iso2dn(m.d))}</span>` : ''}${m.who ? ` — <span data-pv="upl">${esc(drName(m.who))}</span>` : ''}</span></figcaption></figure>`;
        }).join('')}</div></div>`;
      }
      return `<div class="dr-main">${h1}</div>${ap}`;
    } catch (e) { errLog(e, 'drp1'); return h0; }
  };

  /* ---------- تنظیم چاپ ---------- */
  const PV = [['prep', 'تهیه‌کننده'], ['sent', 'تاریخ ارسال'], ['apr', 'تأییدکننده'], ['aprd', 'تاریخ و توضیح تأیید'], ['date', 'تاریخ گزارش'], ['upl', 'بارگذارکننده‌ی عکس‌ها']];
  let CUR = null;
  function open(o) {
    CUR = o;
    const box = document.createElement('div'); box.innerHTML = o.html;
    const first = k => { const el = box.querySelector(`[data-pv="${k}"]`); return el ? el.textContent : ''; };
    const flds = PV.filter(([k]) => box.querySelector(`[data-pv="${k}"]`)).map(([k, l]) => `<div class="fld"><label>${l}</label><input type="text" data-prv="${k}" value="${o.multi ? '' : esc(first(k))}" placeholder="${o.multi ? 'بدون تغییر' : ''}"></div>`).join('');
    const ph = box.querySelector('.dr-ph') ? `<label class="chk mt4"><input type="checkbox" id="prvBy" checked> تاریخ و نام بارگذارکننده زیر عکس‌ها بیاید</label>` : '';
    modal({ title: 'تنظیم چاپ گزارش روزانه', cls: 'wide prv-dlg',
      body: `<div class="prv-top"><div class="grid prv-f">${flds}</div>${ph}<p class="hint" style="margin:6px 0 0">این تغییرها فقط روی همین نسخه‌ی چاپی یا فایل می‌آید؛ خود گزارش و سابقه‌اش دست نمی‌خورد. هر متن دیگری را هم می‌توانید روی پیش‌نمایش کلیک کنید و تغییر دهید.${o.multi ? ' در چاپ کل روز، هر خانه‌ای که پر کنید روی همه‌ی گزارش‌ها اعمال می‌شود.' : ''}</p></div><div class="prv-pv"><div class="rpt" id="prvDoc" contenteditable="true" spellcheck="false">${o.html}</div></div>`,
      foot: `<button class="btn" data-act="prv.reset">${ic('undo', 14)} بازگشت به پیش‌فرض</button><span style="flex:1"></span><button class="btn" data-act="modal.close">بستن</button><button class="btn" data-act="prv.dl">${ic('dl', 14)} دانلود فایل</button><button class="btn pri" data-act="prv.print">${ic('print', 14)} چاپ</button>` });
    setTimeout(() => { const d = document.getElementById('prvDoc'); if (d) d.querySelectorAll('[data-pv]').forEach(el => { el.dataset.pv0 = el.textContent; }); }, 0);
  }
  document.addEventListener('input', e => {
    const t = e.target; if (!t || !t.dataset || !t.dataset.prv) return; const d = document.getElementById('prvDoc'); if (!d) return;
    d.querySelectorAll(`[data-pv="${t.dataset.prv}"]`).forEach(el => { el.textContent = t.value !== '' ? t.value : (CUR && CUR.multi ? (el.dataset.pv0 || '') : ''); });
  });
  document.addEventListener('change', e => { if (e.target && e.target.id === 'prvBy') { const d = document.getElementById('prvDoc'); if (d) d.classList.toggle('prv-noby', !e.target.checked); } });
  const outHtml = () => { const d = document.getElementById('prvDoc'); if (!d) return CUR ? CUR.html : ''; const c = d.cloneNode(true); if (d.classList.contains('prv-noby')) c.querySelectorAll('.dr-ph-by').forEach(x => x.remove()); c.querySelectorAll('[data-pv0]').forEach(x => x.removeAttribute('data-pv0')); return c.innerHTML; };
  ACT['prv.print'] = () => { if (!CUR) return; const h = outHtml(), t = CUR.title; closeModal(); drPrintHtml(h, t); };
  ACT['prv.dl'] = async () => { if (!CUR) return; const h = outHtml(); if (await saveFile(CUR.file, drDoc(h, CUR.title), 'text/html')) toast('فایل ذخیره شد', 'ok'); };
  ACT['prv.reset'] = () => { if (!CUR) return; closeModal(); open(CUR); };
  { const rb = window.roBlock; if (typeof rb === 'function') window.roBlock = function (kind, key) { if (kind === 'act' && /^prv\./.test(key)) return false; return rb.apply(this, arguments); }; }

  /* چاپ و دانلود گزارش‌های روزانه اول به «تنظیم چاپ» می‌روند */
  const fileOf = r => `گزارش روزانه ${drUnitShort(r.u).replace(/\//g, '-')} ${r.date}.html`;
  const one = async r => { if (!r) return null; await drImgsFor([r]); return { html: drRepHtml(r), title: 'گزارش روزانه', file: fileOf(r) }; };
  const day = async () => { const d = S.ui.dr.date; toast('در حال آماده‌سازی…'); await drDayList(d); return { html: drDayHtml(d), title: 'گزارش روزانه‌ی تجمیعی', file: `گزارش روزانه تجمیعی ${d} - ${S.P.info.name}.html`, multi: true }; };
  const wrap = (a, mk) => { const a0 = ACT[a]; if (typeof a0 !== 'function') return; ACT[a] = async function (el) { let o = null; try { o = await mk(el); } catch (e) { errLog(e, 'drp2'); } if (o) return open(o); return a0.apply(this, arguments); }; };
  wrap('dr.print1', () => one(drCur()));
  wrap('dr.dl1', () => one(drCur()));
  wrap('dr.prt', el => one(S.dr.reps.get(el && el.dataset ? el.dataset.key : '')));
  wrap('dr.dayprint', day);
  wrap('dr.daydl', day);

  /* ---------- ظاهر ---------- */
  const css = document.createElement('style');
  css.textContent = '.rpt .dr-pref{margin:4px 0;font-size:11px;color:#555}'
    + '.rpt .dr-ph-pg{break-before:page;page-break-before:always}'
    + '.rpt .dr-ph-hd{display:flex;justify-content:space-between;gap:10px;align-items:baseline;flex-wrap:wrap;border-bottom:1.5px solid #333;padding-bottom:2mm;margin-bottom:4mm;font-size:11.5px}'
    + '.rpt .dr-ph-grid{display:grid;grid-template-columns:1fr 1fr;gap:5mm}'
    + '.rpt .dr-ph{margin:0;break-inside:avoid;page-break-inside:avoid}'
    + '.rpt .dr-ph-box{height:112mm;display:flex;align-items:center;justify-content:center;border:1px solid #C5CFD6;background:#fff;overflow:hidden}'
    + '.rpt .dr-ph-box img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border:0;display:block}'
    + '.rpt .dr-ph figcaption{font-size:10.5px;margin-top:1.5mm;line-height:1.6;color:#222}'
    + '.prv-noby .dr-ph-by{display:none}'
    + '.prv-dlg .prv-f{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}'
    + '.prv-dlg .prv-pv{max-height:62vh;overflow:auto;border:1px solid var(--bd);border-radius:8px;background:#eef1f4;padding:12px;margin-top:10px}'
    + '.prv-dlg .prv-pv .rpt{max-width:210mm;margin:0 auto;padding:10mm;box-shadow:0 1px 4px rgba(0,0,0,.1)}'
    + '.prv-dlg .prv-pv .rpt .dr-ph-pg{border-top:2px dashed #aab6c0;margin-top:10mm;padding-top:6mm}'
    + '.prv-dlg #prvDoc:focus{outline:2px dashed var(--brand,#4A0072);outline-offset:2px}'
    + '.prv-dlg [data-pv]{background:rgba(255,230,120,.35);border-radius:3px}'
    + '@media print{.rpt [data-pv]{background:none!important}}';
  /* در #appcss هم، تا فایل دانلودی (drDoc) همین قالب را داشته باشد */
  const ac = document.getElementById('appcss'); if (ac) ac.textContent += '\n' + css.textContent; else document.head.appendChild(css);
})();

