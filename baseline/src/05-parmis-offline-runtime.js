
/* parmis-offline-runtime: شبیه‌ساز پایگاه‌داده و کاربر برای نسخه‌ی آفلاین (داده در IndexedDB همین مرورگر) */
(function () {
  var D = window.__PARMIS_DUMP; if (!D || !D.cols) return;
  var DBN = 'parmis-off-' + (D.at || 0), store = new Map(), listeners = [], ready = null, idb = null;
  var cl = function (x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); };
  var split = function (p) { p = String(p).replace(/^\/+|\/+$/g, ''); var i = p.lastIndexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  var col = function (c) { var m = store.get(c); if (!m) { m = new Map(); store.set(c, m); } return m; };
  function open() {
    if (ready) return ready;
    ready = new Promise(function (res) {
      var seed = function () { Object.keys(D.cols).forEach(function (c) { (D.cols[c] || []).forEach(function (o) { col(c).set(o.id, o.d); }); }); };
      try {
        var rq = indexedDB.open(DBN, 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('d'); };
        rq.onerror = function () { seed(); res(); };
        rq.onsuccess = function () {
          idb = rq.result; var tx = idb.transaction('d', 'readonly'), os = tx.objectStore('d'), all = os.getAll(), keys = os.getAllKeys();
          tx.oncomplete = function () {
            if (!keys.result.length) { seed(); var t2 = idb.transaction('d', 'readwrite'), o2 = t2.objectStore('d'); store.forEach(function (m, c) { m.forEach(function (v, id) { o2.put(v, c + '\u0001' + id); }); }); t2.oncomplete = function () { res(); }; t2.onerror = function () { res(); }; }
            else { keys.result.forEach(function (k, i) { var a = String(k).split('\u0001'); col(a[0]).set(a[1], all.result[i]); }); res(); }
          };
        };
      } catch (e) { seed(); res(); }
    });
    return ready;
  }
  function persist(c, id, v) { try { if (!idb) return; var t = idb.transaction('d', 'readwrite'), o = t.objectStore('d'); if (v === undefined) o.delete(c + '\u0001' + id); else o.put(v, c + '\u0001' + id); } catch (e) { } }
  function dsnap(c, id) { var m = store.get(c), v = m ? m.get(id) : undefined; return { id: id, exists: v !== undefined, ref: dref(c + '/' + id), metadata: {}, data: function () { return cl(v); } }; }
  function cmp(a, op, b) { switch (op) { case '==': return a === b; case '!=': return a !== b; case '<': return a < b; case '<=': return a <= b; case '>': return a > b; case '>=': return a >= b; case 'in': return (b || []).indexOf(a) >= 0; case 'not-in': return (b || []).indexOf(a) < 0; case 'array-contains': return Array.isArray(a) && a.indexOf(b) >= 0; default: return false; } }
  function run(q) {
    var m = store.get(q.c), L = [];
    if (m) m.forEach(function (v, id) { if (q.w.every(function (w) { var x = w[0] === 'id' && (v || {}).id === undefined ? id : (v || {})[w[0]]; return cmp(x, w[1], w[2]); })) L.push(id); });
    if (q.o.length) L.sort(function (a, b) { for (var i = 0; i < q.o.length; i++) { var f = q.o[i][0], d = q.o[i][1] === 'desc' ? -1 : 1, va = f === 'id' && (m.get(a) || {}).id === undefined ? a : (m.get(a) || {})[f], vb = f === 'id' && (m.get(b) || {}).id === undefined ? b : (m.get(b) || {})[f]; if (va < vb) return -d; if (va > vb) return d; } return 0; });
    if (q.lt) L = L.slice(-q.lt); else if (q.l) L = L.slice(0, q.l);
    return L;
  }
  function qsnap(q, prev) {
    var ids = run(q), docs = ids.map(function (id) { return dsnap(q.c, id); }), ch = [];
    if (prev) { var now = new Map(); docs.forEach(function (d) { now.set(d.id, JSON.stringify(store.get(q.c).get(d.id))); });
      now.forEach(function (s, id) { if (!prev.has(id)) ch.push({ type: 'added', doc: dsnap(q.c, id) }); else if (prev.get(id) !== s) ch.push({ type: 'modified', doc: dsnap(q.c, id) }); });
      prev.forEach(function (s, id) { if (!now.has(id)) ch.push({ type: 'removed', doc: dsnap(q.c, id) }); }); q.prev = now; }
    else { q.prev = new Map(); docs.forEach(function (d) { q.prev.set(d.id, JSON.stringify(store.get(q.c).get(d.id))); ch.push({ type: 'added', doc: d }); }); }
    return { docs: docs, empty: !docs.length, size: docs.length, metadata: {}, forEach: function (f) { docs.forEach(f); }, docChanges: function () { return ch; } };
  }
  function notify(c, id) {
    listeners.slice().forEach(function (l) {
      try { if (l.d && l.d === c + '/' + id) l.f(dsnap(c, id)); else if (l.q && l.q.c === c) l.f(qsnap(l.q, l.q.prev)); } catch (e) { console.warn(e); }
    });
  }
  function write(c, id, v) { var m = col(c); if (v === undefined) m.delete(id); else m.set(id, cl(v)); persist(c, id, v === undefined ? undefined : m.get(id)); setTimeout(function () { notify(c, id); }, 0); }
  function setPath(o, k, v) { var a = k.split('.'), x = o; for (var i = 0; i < a.length - 1; i++) { if (!x[a[i]] || typeof x[a[i]] !== 'object') x[a[i]] = {}; x = x[a[i]]; } if (v && v.__delete__) delete x[a[a.length - 1]]; else x[a[a.length - 1]] = v; }
  function merge(a, b) { Object.keys(b || {}).forEach(function (k) { var v = b[k]; if (v && v.__delete__) delete a[k]; else if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], v); else a[k] = v; }); return a; }
  var uidg = function () { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); };
  function dref(path) {
    var s = split(path), c = s[0], id = s[1];
    return { id: id, path: path,
      get: function () { return open().then(function () { return dsnap(c, id); }); },
      set: function (v, opt) { return open().then(function () { var cur = col(c).get(id); write(c, id, opt && opt.merge && cur ? merge(cl(cur), cl(v)) : v); }); },
      update: function (v) { return open().then(function () { var cur = col(c).get(id); if (cur === undefined) { var e = new Error('not-found'); e.code = 'not-found'; throw e; } var n = cl(cur); Object.keys(v || {}).forEach(function (k) { setPath(n, k, cl(v[k])); }); write(c, id, n); }); },
      delete: function () { return open().then(function () { write(c, id, undefined); }); },
      onSnapshot: function (f, err) { var l = { d: path, f: f }; listeners.push(l); open().then(function () { try { f(dsnap(c, id)); } catch (e) { if (err) err(e); } }); return function () { listeners = listeners.filter(function (x) { return x !== l; }); }; },
      acquire: function () { return Promise.resolve({ acquired: true }); }, release: function () { return Promise.resolve(true); },
      collection: function (sub) { return cref(path + '/' + sub); }, doc: function (p) { return dref(path + '/' + p); } };
  }
  function cref(c, q) {
    q = q || { c: String(c).replace(/^\/+|\/+$/g, ''), w: [], o: [], l: 0, lt: 0 };
    var nq = function (ch) { var x = { c: q.c, w: q.w.slice(), o: q.o.slice(), l: q.l, lt: q.lt }; ch(x); return cref(c, x); };
    return { id: q.c.split('/').pop(), path: q.c,
      doc: function (id) { return id === undefined ? dref(q.c + '/' + uidg()) : dref(q.c + '/' + id); },
      add: function (v) { var id = uidg(); return open().then(function () { write(q.c, id, v); return dref(q.c + '/' + id); }); },
      where: function (f, op, v) { return nq(function (x) { x.w.push([f, op, v]); }); },
      orderBy: function (f, d) { return nq(function (x) { x.o.push([f, d || 'asc']); }); },
      limit: function (n) { return nq(function (x) { x.l = n; }); }, limitToLast: function (n) { return nq(function (x) { x.lt = n; }); },
      get: function () { return open().then(function () { return qsnap({ c: q.c, w: q.w, o: q.o, l: q.l, lt: q.lt }); }); },
      onSnapshot: function (f, err) { var lq = { c: q.c, w: q.w, o: q.o, l: q.l, lt: q.lt }, l = { q: lq, f: f }; listeners.push(l); open().then(function () { try { f(qsnap(lq)); } catch (e) { if (err) err(e); } }); return function () { listeners = listeners.filter(function (x) { return x !== l; }); }; },
      collection: function (sub) { return cref(q.c + '/' + sub); } };
  }
  var api = { doc: function (p) { return dref(p); }, collection: function (p) { return cref(p); } };
  var me = D.me || {}, prof = D.profiles || {};
  var user = { id: function () { return Promise.resolve(me.id || 'offline'); }, me: function () { return Promise.resolve({ id: me.id || 'offline', name: me.name || '', email: me.email || '' }); },
    isOwner: function () { return Promise.resolve(!!me.owner); }, canEdit: function () { return Promise.resolve(true); }, can: function () { return Promise.resolve(true); },
    profiles: function (ids) { var o = {}; (ids || []).forEach(function (i) { if (prof[i]) o[i] = prof[i]; }); return Promise.resolve(o); },
    search: function (q) { q = String(q || '').toLowerCase(); return Promise.resolve(Object.keys(prof).filter(function (i) { var p = prof[i] || {}; return ((p.name || '') + ' ' + (p.email || '')).toLowerCase().indexOf(q) >= 0; }).map(function (i) { return { id: i, name: prof[i].name, email: prof[i].email }; })); } };
  window.claude = { offline: true, use: function (n) { return open().then(function () { return n === 'db' ? api : n === 'user' ? user : null; }); } };
})();

