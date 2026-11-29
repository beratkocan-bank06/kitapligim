/* Kitaplığım – saf mantık katmanı (tarayıcı + Node testleri) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUS = ['unread', 'reading', 'read'];
  var STATUS_RANK = { unread: 0, reading: 1, read: 2 };
  var STATUS_LABEL = { unread: 'Okunmadı', reading: 'Okuyorum', read: 'Okundu' };

  /* ---------- ISBN ---------- */
  function cleanIsbn(s) {
    return String(s || '').toUpperCase().replace(/[^0-9X]/g, '');
  }
  function isValidIsbn13(s) {
    if (!/^97[89]\d{10}$/.test(s)) return false;
    var sum = 0;
    for (var i = 0; i < 12; i++) sum += (+s[i]) * (i % 2 ? 3 : 1);
    return (10 - (sum % 10)) % 10 === +s[12];
  }
  function isValidIsbn10(s) {
    if (!/^\d{9}[\dX]$/.test(s)) return false;
    var sum = 0;
    for (var i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : +s[i]) * (10 - i);
    return sum % 11 === 0;
  }
  function isbn10to13(s) {
    var b = '978' + s.slice(0, 9), sum = 0;
    for (var i = 0; i < 12; i++) sum += (+b[i]) * (i % 2 ? 3 : 1);
    return b + ((10 - (sum % 10)) % 10);
  }
  /** Her türlü girişi geçerli ISBN-13'e çevirir; geçersizse null. */
  function toIsbn13(input) {
    var s = cleanIsbn(input);
    if (s.length === 13 && isValidIsbn13(s)) return s;
    if (s.length === 10 && isValidIsbn10(s)) return isbn10to13(s);
    return null;
  }
  function formatIsbn(s) {
    return s && s.length === 13 ? s.slice(0, 3) + '-' + s.slice(3) : (s || '');
  }

  /* ---------- Metin normalleştirme (Türkçe) ---------- */
  var TR_MAP = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };
  function norm(s) {
    s = String(s || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
    s = s.replace(/[çğıöşüâîû]/g, function (c) { return TR_MAP[c]; });
    s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
    s = s.replace(/[^a-z0-9]+/g, ' ').trim();
    return s;
  }
  var STOP = { 've': 1, 'ile': 1, 'bir': 1, 'the': 1, 'a': 1, 'an': 1, 'of': 1, 'and': 1, 'de': 1, 'da': 1 };
  function tokens(s) {
    return norm(s).split(' ').filter(function (t) { return t && !STOP[t]; });
  }
  function titleSimilarity(a, b) {
    var A = tokens(a), B = tokens(b);
    if (!A.length || !B.length) return 0;
    var setB = {}, inter = 0;
    B.forEach(function (t) { setB[t] = 1; });
    var setA = {};
    A.forEach(function (t) { if (!setA[t]) { setA[t] = 1; if (setB[t]) inter++; } });
    var uA = Object.keys(setA).length, uB = Object.keys(setB).length;
    var jac = inter / (uA + uB - inter);
    var contain = inter / Math.min(uA, uB); // "İnce Memed" ⊂ "İnce Memed 1"
    return Math.max(jac, contain >= 1 && Math.min(uA, uB) >= 2 ? 0.9 : contain * 0.8);
  }
  function authorMatches(a, b) {
    var A = tokens(a), B = tokens(b);
    if (!A.length || !B.length) return null; // bilinmiyor
    var last = function (t) { return t[t.length - 1]; };
    if (last(A) === last(B)) return true;
    return A.some(function (t) { return t.length > 2 && B.indexOf(t) >= 0; });
  }
  /** Kütüphanede başlık+yazar benzerliğine göre aday kitaplar (en iyiden). */
  function findSimilar(books, title, author, minScore) {
    minScore = minScore == null ? 0.75 : minScore;
    var out = [];
    books.forEach(function (b) {
      var t = titleSimilarity(title, b.title);
      if (t < minScore) return;
      var am = authorMatches(author, b.author);
      if (am === false) return;
      out.push({ book: b, score: t + (am ? 0.1 : 0) });
    });
    return out.sort(function (x, y) { return y.score - x.score; });
  }

  /* ---------- Tarih ---------- */
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var p = iso.slice(0, 10).split('-');
    return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : iso;
  }

  /* ---------- Okuma günlüğü ---------- */
  /** Günlüğü tarihe göre sıralar, her kaydın okunan sayfa sayısını yeniden hesaplar,
   *  kitabın currentPage alanını son kayda eşitler. Kitap nesnesini değiştirir ve döndürür. */
  function recomputeLog(book) {
    var log = (book.log || []).slice();
    log.forEach(function (e, i) { if (e.seq == null) e.seq = i; });
    log.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq; });
    var prev = book.startPage || 0;
    log.forEach(function (e, i) {
      e.page = Math.max(0, Math.round(+e.page || 0));
      e.pages = Math.max(0, e.page - prev);
      e.seq = i;
      prev = e.page;
    });
    book.log = log;
    if (log.length) book.currentPage = log[log.length - 1].page;
    return book;
  }
  function addLogEntry(book, date, page) {
    book.log = (book.log || []).concat([{ date: date || today(), page: +page, seq: 1e9 }]);
    return recomputeLog(book);
  }
  function removeLogEntry(book, index) {
    book.log = (book.log || []).filter(function (_, i) { return i !== index; });
    recomputeLog(book);
    if (!book.log.length) book.currentPage = book.startPage || 0;
    return book;
  }
  function progress(book) {
    var total = +book.totalPages || 0, cur = +book.currentPage || 0;
    var pct = total ? Math.min(100, Math.round(cur * 100 / total)) : null;
    var log = book.log || [];
    var avg = null;
    if (log.length) {
      var sum = log.reduce(function (s, e) { return s + e.pages; }, 0);
      var days = {};
      log.forEach(function (e) { days[e.date] = 1; });
      avg = Math.round(sum / Object.keys(days).length);
    }
    return { current: cur, total: total, percent: pct, avgPerDay: avg };
  }

  /* ---------- Kitap kaydı ---------- */
  function uid() {
    return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function newBook(fields) {
    var now = new Date().toISOString();
    var b = {
      id: uid(), isbn: null, title: '', author: '', status: 'unread',
      readDate: '', rating: 0, shelf: '', note: '',
      totalPages: 0, currentPage: 0, startPage: 0, log: [],
      cover: '', addedAt: now, updatedAt: now, needsInfo: false
    };
    return sanitize(Object.assign(b, fields || {}));
  }
  function sanitize(b) {
    b.isbn = b.isbn ? toIsbn13(b.isbn) : null;
    b.title = String(b.title || '').trim();
    b.author = String(b.author || '').trim();
    if (STATUS.indexOf(b.status) < 0) b.status = 'unread';
    b.rating = Math.max(0, Math.min(5, Math.round(+b.rating || 0)));
    b.totalPages = Math.max(0, Math.round(+b.totalPages || 0));
    b.currentPage = Math.max(0, Math.round(+b.currentPage || 0));
    b.startPage = Math.max(0, Math.round(+b.startPage || 0));
    b.shelf = String(b.shelf || ''); b.note = String(b.note || '');
    b.readDate = /^\d{4}-\d{2}-\d{2}$/.test(b.readDate || '') ? b.readDate : '';
    if (!Array.isArray(b.log)) b.log = [];
    b.log = b.log.filter(function (e) { return e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && isFinite(+e.page); })
      .map(function (e, i) { return { date: e.date, page: +e.page, seq: i }; });
    recomputeLog(b);
    if (typeof b.cover !== 'string' || !/^(https:\/\/|data:image\/)/.test(b.cover)) b.cover = '';
    return b;
  }
  /** Durum değişince yan alanları düzenler. */
  function setStatus(book, status) {
    book.status = status;
    if (status === 'read' && !book.readDate) book.readDate = today();
    if (status === 'read' && book.totalPages && !book.log.length) book.currentPage = book.totalPages;
    return book;
  }
  function bookKey(b) {
    if (b.isbn) return 'i:' + b.isbn;
    return 't:' + norm(b.title) + '|' + norm(b.author);
  }

  /* ---------- Arama / filtre ---------- */
  function filterBooks(books, query, status) {
    var q = norm(query), qIsbn = cleanIsbn(query);
    return books.filter(function (b) {
      if (status && status !== 'all' && b.status !== status) return false;
      if (!q) return true;
      if (qIsbn.length >= 4 && b.isbn && b.isbn.indexOf(qIsbn) >= 0) return true;
      return (norm(b.title) + ' ' + norm(b.author) + ' ' + norm(b.shelf)).indexOf(q) >= 0;
    }).sort(function (a, b) { return norm(a.title) < norm(b.title) ? -1 : 1; });
  }
  function counts(books) {
    var c = { total: books.length, unread: 0, reading: 0, read: 0 };
    books.forEach(function (b) { c[b.status]++; });
    return c;
  }

  /* ---------- İçe / dışa aktarma ---------- */
  function exportData(books) {
    return { app: 'kitapligim', version: 1, exportedAt: new Date().toISOString(), books: books };
  }
  /** Dosya içeriğini kitap listesine çevirir. Desteklenen: uygulamanın kendi dosyası,
   *  {books:[...]}, düz dizi. Varsayılan durum: okunmadı. */
  function parseImport(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('Dosya okunamadı: geçerli bir JSON değil.'); }
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.books) ? data.books : null);
    if (!list) throw new Error('Dosyada kitap listesi bulunamadı.');
    var out = [], skipped = 0;
    list.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') { skipped++; return; }
      var f = {
        isbn: raw.isbn || raw.isbn13 || raw.ISBN || null,
        title: raw.title || raw.baslik || raw.ad || '',
        author: raw.author || raw.yazar || (Array.isArray(raw.authors) ? raw.authors.join(', ') : ''),
        status: raw.status || 'unread', readDate: raw.readDate, rating: raw.rating,
        shelf: raw.shelf || raw.raf || '', note: raw.note || raw.not || '',
        totalPages: raw.totalPages || raw.pageCount, currentPage: raw.currentPage,
        startPage: raw.startPage, log: raw.log, cover: raw.cover,
        addedAt: raw.addedAt, updatedAt: raw.updatedAt
      };
      Object.keys(f).forEach(function (k) { if (f[k] === undefined) delete f[k]; });
      if (!f.title && !f.isbn) { skipped++; return; }
      var b = newBook(f);
      if (raw.id && typeof raw.id === 'string') b.id = raw.id.slice(0, 40);
      if (!b.title) b.needsInfo = true;
      out.push(b);
    });
    return { books: out, skipped: skipped };
  }
  /** Gelen kitapları mevcut listeyle karşılaştırır (önizleme için). */
  function planImport(existing, incoming) {
    var byKey = {}, byIsbn = {};
    existing.forEach(function (b) { byKey[bookKey(b)] = b; if (b.isbn) byIsbn[b.isbn] = b; });
    var seen = {};
    return incoming.map(function (b) {
      var k = bookKey(b);
      if (seen[k]) return { book: b, kind: 'dup' };
      seen[k] = 1;
      var match = (b.isbn && byIsbn[b.isbn]) || byKey[k];
      if (!match && !b.isbn) {
        var sim = findSimilar(existing, b.title, b.author, 0.95);
        if (sim.length) match = sim[0].book;
      }
      return { book: b, kind: match ? 'exists' : (b.isbn ? 'new' : 'new-noisbn'), match: match || null };
    });
  }
  /** İki kaydı birleştirir: boş alanları doldurur, daha ileri okuma durumunu korur, günlükleri birleştirir. */
  function mergeBook(a, b) {
    var m = Object.assign({}, a);
    ['isbn', 'title', 'author', 'shelf', 'note', 'cover', 'readDate'].forEach(function (k) { if (!m[k] && b[k]) m[k] = b[k]; });
    ['totalPages', 'rating', 'startPage'].forEach(function (k) { if (!m[k] && b[k]) m[k] = b[k]; });
    if (STATUS_RANK[b.status] > STATUS_RANK[m.status]) m.status = b.status;
    var seen = {}, log = [];
    (a.log || []).concat(b.log || []).forEach(function (e) {
      var k = e.date + '|' + e.page;
      if (!seen[k]) { seen[k] = 1; log.push({ date: e.date, page: e.page }); }
    });
    m.log = log;
    recomputeLog(m);
    if (!log.length) m.currentPage = Math.max(a.currentPage || 0, b.currentPage || 0);
    m.needsInfo = !m.title;
    m.updatedAt = new Date().toISOString();
    return m;
  }
  /** mode: 'merge' | 'replace'. Sonuç: yeni tam liste ve istatistik. */
  function applyImport(existing, incoming, mode) {
    if (mode === 'replace') {
      var seenR = {}, outR = [];
      incoming.forEach(function (b) {
        var k = bookKey(b);
        if (seenR[k] != null) outR[seenR[k]] = mergeBook(outR[seenR[k]], b);
        else { seenR[k] = outR.length; outR.push(b); }
      });
      return { books: outR, added: outR.length, merged: 0 };
    }
    var list = existing.slice(), added = 0, merged = 0;
    planImport(list, incoming).forEach(function (p) {
      if (p.kind === 'dup') return;
      if (p.match) {
        var i = list.indexOf(p.match);
        list[i] = mergeBook(p.match, p.book); merged++;
      } else { list.push(p.book); added++; }
    });
    // aynı dosyadaki tekrarları da birleştir
    return { books: list, added: added, merged: merged };
  }

  /* ---------- Tarama sonucu ---------- */
  /** Barkodla kütüphanede arama: exact | similar | none */
  function lookupLocal(books, isbn13, info) {
    var exact = books.filter(function (b) { return b.isbn === isbn13; })[0];
    if (exact) return { kind: 'exact', book: exact };
    if (info && info.title) {
      var sim = findSimilar(books.filter(function (b) { return b.isbn !== isbn13; }), info.title, info.author);
      if (sim.length) return { kind: 'similar', book: sim[0].book, candidates: sim.slice(0, 3).map(function (s) { return s.book; }) };
    }
    return { kind: 'none' };
  }

  return {
    STATUS: STATUS, STATUS_LABEL: STATUS_LABEL,
    cleanIsbn: cleanIsbn, toIsbn13: toIsbn13, isValidIsbn13: isValidIsbn13, formatIsbn: formatIsbn,
    norm: norm, titleSimilarity: titleSimilarity, authorMatches: authorMatches, findSimilar: findSimilar,
    today: today, fmtDate: fmtDate,
    recomputeLog: recomputeLog, addLogEntry: addLogEntry, removeLogEntry: removeLogEntry, progress: progress,
    newBook: newBook, sanitize: sanitize, setStatus: setStatus, bookKey: bookKey,
    filterBooks: filterBooks, counts: counts,
    exportData: exportData, parseImport: parseImport, planImport: planImport, mergeBook: mergeBook, applyImport: applyImport,
    lookupLocal: lookupLocal
  };
});
