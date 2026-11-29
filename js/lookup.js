/* Kitaplığım – ISBN ile kitap bilgisi (Google Books + Open Library) */
(function () {
  'use strict';
  function withTimeout(p, ms) {
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('zaman aşımı')); }, ms); })]);
  }
  function https(u) { return u ? String(u).replace(/^http:/, 'https:') : ''; }

  function google(isbn) {
    return withTimeout(fetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn), 8000)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var v = j && j.items && j.items[0] && j.items[0].volumeInfo;
        if (!v) return null;
        return {
          title: [v.title, v.subtitle].filter(Boolean).join(': '),
          author: (v.authors || []).join(', '),
          totalPages: v.pageCount || 0,
          cover: https(v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)),
          source: 'Google Books'
        };
      }).catch(function () { return null; });
  }
  function openLibrary(isbn) {
    return withTimeout(fetch('https://openlibrary.org/api/books?bibkeys=ISBN:' + isbn + '&format=json&jscmd=data'), 8000)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var v = j && j['ISBN:' + isbn];
        if (!v) return null;
        return {
          title: v.title || '',
          author: (v.authors || []).map(function (a) { return a.name; }).join(', '),
          totalPages: v.number_of_pages || 0,
          cover: https(v.cover && (v.cover.medium || v.cover.small)),
          source: 'Open Library'
        };
      }).catch(function () { return null; });
  }
  /** İki kaynağı paralel sorgular, eksik alanları birbirinden tamamlar. */
  function lookupIsbn(isbn) {
    if (!navigator.onLine) return Promise.resolve(null);
    return Promise.all([google(isbn), openLibrary(isbn)]).then(function (r) {
      var a = r[0], b = r[1];
      if (!a && !b) return null;
      var m = Object.assign({}, b || {}, a || {});
      ['title', 'author', 'totalPages', 'cover'].forEach(function (k) { if (!m[k]) m[k] = (b && b[k]) || (a && a[k]) || m[k]; });
      return m;
    });
  }
  self.Lookup = { lookupIsbn: lookupIsbn };
})();
