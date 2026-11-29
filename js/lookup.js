/* Kitaplığım – ISBN ile kitap bilgisi (Google Books + Open Library)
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
  self.Lookup = { lookupIsbn: lookupIsbn };
})();
