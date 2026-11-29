/* Kitaplığım – ISBN ile kitap bilgisi (Google Books + Open Library; v0.3.2: D&R + Kitapyurdu aracısı)
 * v0.1.1: sonuç durumu döner → {status:'found'|'notfound'|'error'|'offline', info, detail} */
(function () {
  'use strict';
  function withTimeout(p, ms) {
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('zaman aşımı')); }, ms); })]);
  }
  function https(u) { return u ? String(u).replace(/^http:/, 'https:') : ''; }
  // her kaynak: {ok:true, info|null} ya da {ok:false, detail}
  function google(isbn) {
    var key = self.KITAPLIGIM_GOOGLE_KEY ? '&key=' + encodeURIComponent(self.KITAPLIGIM_GOOGLE_KEY) : '';
    return withTimeout(fetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn + key), 8000)
      .then(function (r) {
        if (r.status === 429) return { ok: false, detail: 'Google Books günlük sorgu sınırı doldu' };
        if (!r.ok) return { ok: false, detail: 'Google Books hata ' + r.status };
        return r.json().then(function (j) {
          var v = j && j.items && j.items[0] && j.items[0].volumeInfo;
          return { ok: true, info: v ? {
            title: [v.title, v.subtitle].filter(Boolean).join(': '),
            author: (v.authors || []).join(', '),
            totalPages: v.pageCount || 0,
            cover: https(v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)),
            source: 'Google Books'
          } : null };
        });
      }).catch(function (e) { return { ok: false, detail: 'Google Books: ' + e.message }; });
  }
  function openLibrary(isbn) {
    return withTimeout(fetch('https://openlibrary.org/api/books?bibkeys=ISBN:' + isbn + '&format=json&jscmd=data'), 8000)
      .then(function (r) {
        if (!r.ok) return { ok: false, detail: 'Open Library hata ' + r.status };
        return r.json().then(function (j) {
          var v = j && j['ISBN:' + isbn];
          return { ok: true, info: v ? {
            title: v.title || '',
            author: (v.authors || []).map(function (a) { return a.name; }).join(', '),
            totalPages: v.number_of_pages || 0,
            cover: https(v.cover && (v.cover.medium || v.cover.small)),
            source: 'Open Library'
          } : null };
        });
      }).catch(function (e) { return { ok: false, detail: 'Open Library: ' + e.message }; });
  }
  function lookupIsbn(isbn) {
    if (!navigator.onLine) return Promise.resolve({ status: 'offline', info: null });
    return Promise.all([google(isbn), openLibrary(isbn)]).then(function (r) {
      var a = r[0].info, b = r[1].info;
      if (a || b) {
        var m = Object.assign({}, b || {}, a || {});
        ['title', 'author', 'totalPages', 'cover'].forEach(function (k) { if (!m[k]) m[k] = (b && b[k]) || (a && a[k]) || m[k]; });
        return { status: 'found', info: m };
      }
      var errs = r.filter(function (x) { return !x.ok; }).map(function (x) { return x.detail; });
      // hiçbir kaynak bulamadı: biri hata verdiyse "bulunamadı" kesin değil
      return { status: errs.length ? 'error' : 'notfound', info: null, detail: errs.join('; ') };
    });
  }
  /* ---- v0.3.2: D&R / Kitapyurdu aracısı (Cloudflare Worker) ---- */
  var ARACI = String(self.KITAPLIGIM_ARACI || 'https://kitap-araci.berat-kocan.workers.dev').replace(/\/+$/, '');
  function araciVar() { return /^https:\/\//.test(ARACI); }
  function toInfo(b) {
    return { title: b.title || '', author: b.author || '', totalPages: b.pages || 0, cover: https(b.cover), publisher: b.publisher || '',
      isbn: b.isbn || '', url: b.url || '', source: b.source || 'Kitapçı' };
  }
  /** ISBN ile kitapçıda ara → {status:'found'|'notfound'|'error'|'offline'|'off', info} */
  function storeIsbn(isbn) {
    if (!araciVar()) return Promise.resolve({ status: 'off', info: null });
    if (!navigator.onLine) return Promise.resolve({ status: 'offline', info: null });
    return withTimeout(fetch(ARACI + '/isbn/' + isbn), 20000).then(function (r) { return r.json(); }).then(function (j) {
      if (j.found && j.book) return { status: 'found', info: toInfo(j.book) };
      return { status: j.ok ? 'notfound' : 'error', info: null, detail: (j.errors || []).join('; ') || j.error || '' };
    }).catch(function (e) { return { status: 'error', info: null, detail: 'Kitapçı aracısı: ' + e.message }; });
  }
  /** Ad (+yazar) ile kitapçıda ara → {status, results:[info…]} */
  function storeSearch(title, author) {
    if (!araciVar()) return Promise.resolve({ status: 'off', results: [] });
    if (!navigator.onLine) return Promise.resolve({ status: 'offline', results: [] });
    var u = ARACI + '/ara?q=' + encodeURIComponent(title || '') + (author ? '&a=' + encodeURIComponent(author) : '');
    return withTimeout(fetch(u), 30000).then(function (r) { return r.json(); }).then(function (j) {
      var list = (j.results || []).map(toInfo);
      return { status: list.length ? 'found' : (j.ok ? 'notfound' : 'error'), results: list, detail: (j.errors || []).join('; ') || j.error || '' };
    }).catch(function (e) { return { status: 'error', results: [], detail: 'Kitapçı aracısı: ' + e.message }; });
  }
  /** Önce Google Books + Open Library, bulunamazsa D&R → Kitapyurdu */
  function lookupAll(isbn) {
    return lookupIsbn(isbn).then(function (res) {
      if (res.status === 'found' || res.status === 'offline') return res;
      return storeIsbn(isbn).then(function (s) {
        if (s.status === 'found') return { status: 'found', info: s.info, fromStore: true };
        if (s.status === 'off') return res;
        var detail = [res.detail, s.detail].filter(Boolean).join('; ');
        return { status: res.status === 'notfound' && s.status === 'notfound' ? 'notfound' : (res.status === 'error' || s.status === 'error' ? 'error' : 'notfound'), info: null, detail: detail };
      });
    });
  }
  self.Lookup = { lookupIsbn: lookupIsbn, lookupAll: lookupAll, storeIsbn: storeIsbn, storeSearch: storeSearch, araciVar: araciVar };
})();
