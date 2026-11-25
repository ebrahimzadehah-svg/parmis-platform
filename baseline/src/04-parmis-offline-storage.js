
/* parmis-offline-storage: حافظه‌ی جدای هر نسخه‌ی آفلاین در مرورگر */
(function offStoreRt() {
    var D = window.__PARMIS_DUMP; if (!D || !D.cols) return;
    try {
      var f0 = window.fetch;
      if (f0) window.fetch = function (u) {
        var s = typeof u === 'string' ? u : (u && u.url) || String(u || '');
        if (/^(\.\/)?api\//.test(s) || /^[^:?#]*\.php([?#]|$)/.test(s)) return Promise.resolve(new Response('{"error":"offline"}', { status: 503, headers: { 'Content-Type': 'application/json' } }));
        return f0.apply(window, arguments);
      };
    } catch (e) { }
    var real = null; try { real = window.localStorage; if (real) real.getItem('pxo'); } catch (e) { real = null; }
    if (!real) return;
    var NS = 'pxo' + (D.at || 0) + ':';
    var own = function () { var a = []; for (var i = 0; i < real.length; i++) { var k = real.key(i); if (k && k.indexOf(NS) === 0) a.push(k.slice(NS.length)); } return a; };
    var ls = {
      getItem: function (k) { return real.getItem(NS + k); },
      setItem: function (k, v) { real.setItem(NS + k, String(v)); },
      removeItem: function (k) { real.removeItem(NS + k); },
      clear: function () { own().forEach(function (k) { real.removeItem(NS + k); }); },
      key: function (i) { var a = own(); return i >= 0 && i < a.length ? a[i] : null; }
    };
    Object.defineProperty(ls, 'length', { get: function () { return own().length; } });
    try { Object.defineProperty(window, 'localStorage', { configurable: true, enumerable: true, get: function () { return ls; } }); } catch (e) { }
  })();

