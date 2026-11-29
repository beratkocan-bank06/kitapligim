/* Kitaplığım – saf mantık katmanı (tarayıcı + Node testleri)
 * v0.2: kitabın sahibi (owner) + kişiye göre okuma bilgisi (reads[kişi]) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUS = ['unread', 'reading', 'read'];
  var STATUS_RANK = { unread: 0, reading: 1, read: 2 };
  var STATUS_LABEL = { unread: 'Okunmadı', reading: 'Okuyor', read: 'Okundu' };
  var SHARED = 'ortak', ALL = 'all';
  var DEFAULT_PEOPLE = [{ id: 'berat', name: 'Berat' }, { id: 'asli', name: 'Aslı' }, { id: 'ayca', name: 'Ayça' }];

  /* ---------- ISBN ---------- */
  function cleanIsbn(s) { return String(s || '').toUpperCase().replace(/[^0-9X]/g, ''); }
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
  function toIsbn13(input) {
    var s = cleanIsbn(input);
    if (s.length === 13 && isValidIsbn13(s)) return s;
    if (s.length === 10 && isValidIsbn10(s)) return isbn10to13(s);
    return null;
  }
  function formatIsbn(s) { return s && s.length === 13 ? s.slice(0, 3) + '-' + s.slice(3) : (s || ''); }

  /* ---------- Metin (Türkçe) ---------- */
  var TR_MAP = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };
  function norm(s) {
    s = String(s || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
    s = s.replace(/[çğıöşüâîû]/g, function (c) { return TR_MAP[c]; });
    s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return s.replace(/[^a-z0-9]+/g, ' ').trim();
  }
  var STOP = { 've': 1, 'ile': 1, 'bir': 1, 'the': 1, 'a': 1, 'an': 1, 'of': 1, 'and': 1, 'de': 1, 'da': 1 };
  function tokens(s) { return norm(s).split(' ').filter(function (t) { return t && !STOP[t]; }); }
  function titleSimilarity(a, b) {
    var A = tokens(a), B = tokens(b);
    if (!A.length || !B.length) return 0;
    var setB = {}, setA = {}, inter = 0;
    B.forEach(function (t) { setB[t] = 1; });
    A.forEach(function (t) { if (!setA[t]) { setA[t] = 1; if (setB[t]) inter++; } });
    var uA = Object.keys(setA).length, uB = Object.keys(setB).length;
    var jac = inter / (uA + uB - inter), contain = inter / Math.min(uA, uB);
    return Math.max(jac, contain >= 1 && Math.min(uA, uB) >= 2 ? 0.9 : contain * 0.8);
  }
  function authorMatches(a, b) {
    var A = tokens(a), B = tokens(b);
    if (!A.length || !B.length) return null;
    if (A[A.length - 1] === B[B.length - 1]) return true;
    return A.some(function (t) { return t.length > 2 && B.indexOf(t) >= 0; });
  }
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
  /** Türkçe iyelik: Berat'ın, Aslı'nın, Ayça'nın, Umut'un, Gönül'ün */
  function possessive(name) {
    name = String(name || '').trim();
    var low = name.toLocaleLowerCase('tr-TR'), vowels = low.match(/[aeıioöuü]/g);
    var v = vowels ? vowels[vowels.length - 1] : 'e';
    var suf = { a: 'ın', ı: 'ın', e: 'in', i: 'in', o: 'un', u: 'un', ö: 'ün', ü: 'ün' }[v];
    var endsVowel = /[aeıioöuü]$/.test(low);
    return name + "'" + (endsVowel ? 'n' : '') + suf;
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

  /* ---------- Kişi listesi ---------- */
  function personName(people, id) {
    if (id === SHARED) return 'Ortak';
    var p = (people || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : id;
  }
  function isPerson(people, id) { return (people || []).some(function (p) { return p.id === id; }); }
  function personIdByName(people, name) {
    var n = norm(name);
    if (!n) return null;
    if (n === 'ortak' || n === 'ortak kitaplik' || n === 'ev') return SHARED;
    var p = (people || []).filter(function (x) { return norm(x.name) === n || x.id === n; })[0];
    return p ? p.id : null;
  }
  function newPersonId(people, name) {
    var base = norm(name).replace(/ /g, '-') || 'kisi', id = base, i = 2;
    while ((people || []).some(function (p) { return p.id === id; }) || id === SHARED || id === ALL) id = base + '-' + (i++);
    return id;
  }

  /* ---------- Okuma kaydı (kişi başına) ---------- */
  function emptyRead() { return { status: 'unread', readDate: '', rating: 0, note: '', currentPage: 0, startPage: 0, log: [] }; }
  function sanitizeRead(r) {
    r = Object.assign(emptyRead(), r || {});
    if (STATUS.indexOf(r.status) < 0) r.status = 'unread';
    r.rating = Math.max(0, Math.min(5, Math.round(+r.rating || 0)));
    r.currentPage = Math.max(0, Math.round(+r.currentPage || 0));
    r.startPage = Math.max(0, Math.round(+r.startPage || 0));
    r.note = String(r.note || '');
    r.readDate = /^\d{4}-\d{2}-\d{2}$/.test(r.readDate || '') ? r.readDate : '';
    if (!Array.isArray(r.log)) r.log = [];
    r.log = r.log.filter(function (e) { return e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && isFinite(+e.page); })
      .map(function (e, i) { return { date: e.date, page: +e.page, seq: i }; });
    recomputeLog(r);
    return { status: r.status, readDate: r.readDate, rating: r.rating, note: r.note, currentPage: r.currentPage, startPage: r.startPage, log: r.log };
  }
  function isEmptyRead(r) { return !r || (r.status === 'unread' && !r.readDate && !r.rating && !r.note && !r.currentPage && !(r.log && r.log.length)); }
  /** Kitapta kişinin okuma kaydını döndürür (yoksa boş kayıt oluşturur ve ekler). */
  function readOf(book, pid) {
    book.reads = book.reads || {};
    if (!book.reads[pid]) book.reads[pid] = emptyRead();
    return book.reads[pid];
  }
  function statusOf(book, pid) { var r = book.reads && book.reads[pid]; return r ? r.status : 'unread'; }

  function recomputeLog(read) {
    var log = (read.log || []).slice();
    log.forEach(function (e, i) { if (e.seq == null) e.seq = i; });
    log.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq; });
    var prev = read.startPage || 0;
    log.forEach(function (e, i) {
      e.page = Math.max(0, Math.round(+e.page || 0));
      e.pages = Math.max(0, e.page - prev);
      e.seq = i; prev = e.page;
    });
    read.log = log;
    if (log.length) read.currentPage = log[log.length - 1].page;
    return read;
  }
  function addLogEntry(read, date, page) {
    read.log = (read.log || []).concat([{ date: date || today(), page: +page, seq: 1e9 }]);
    return recomputeLog(read);
  }
  function removeLogEntry(read, index) {
    read.log = (read.log || []).filter(function (_, i) { return i !== index; });
    recomputeLog(read);
    if (!read.log.length) read.currentPage = read.startPage || 0;
    return read;
  }
  function progress(read, totalPages) {
    var total = +totalPages || 0, cur = +(read && read.currentPage) || 0;
    var pct = total ? Math.min(100, Math.round(cur * 100 / total)) : null;
    var log = (read && read.log) || [], avg = null;
    if (log.length) {
      var sum = log.reduce(function (s, e) { return s + e.pages; }, 0), days = {};
      log.forEach(function (e) { days[e.date] = 1; });
      avg = Math.round(sum / Object.keys(days).length);
    }
    return { current: cur, total: total, percent: pct, avgPerDay: avg };
  }
  function setStatus(read, status, totalPages) {
    read.status = status;
    if (status === 'read' && !read.readDate) read.readDate = today();
    if (status === 'read' && totalPages && !(read.log && read.log.length)) read.currentPage = totalPages;
    return read;
  }

  /* ---------- Kitap ---------- */
  function uid() { return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  var V1_READ_FIELDS = ['status', 'readDate', 'rating', 'note', 'currentPage', 'startPage', 'log'];
  /** v0.1 kaydını (kitap başına tek okuma) v0.2'ye taşır: okuma bilgisi migrateTo kişisine yazılır. */
  function sanitize(b, opts) {
    opts = opts || {};
    b = Object.assign({}, b);
    var hasV1 = V1_READ_FIELDS.some(function (k) { return b[k] !== undefined; });
    if (!b.reads && hasV1) {
      var r = {};
      V1_READ_FIELDS.forEach(function (k) { if (b[k] !== undefined) r[k] = b[k]; });
      b.reads = {}; b.reads[opts.migrateTo || 'berat'] = r;
    }
    V1_READ_FIELDS.forEach(function (k) { delete b[k]; });
    var reads = {};
    Object.keys(b.reads || {}).forEach(function (pid) {
      if (!/^[a-z0-9-]{1,40}$/.test(pid)) return;
      var s = sanitizeRead(b.reads[pid]);
      if (!isEmptyRead(s)) reads[pid] = s;
    });
    var now = new Date().toISOString();
    return {
      id: typeof b.id === 'string' && b.id ? b.id.slice(0, 40) : uid(),
      isbn: b.isbn ? toIsbn13(b.isbn) : null,
      title: String(b.title || '').trim(),
      author: String(b.author || '').trim(),
      owner: typeof b.owner === 'string' && /^[a-z0-9-]{1,40}$/.test(b.owner) ? b.owner : (opts.defaultOwner || SHARED),
      shelf: String(b.shelf || ''),
      cover: typeof b.cover === 'string' && /^(https:\/\/|data:image\/)/.test(b.cover) ? b.cover : '',
      totalPages: Math.max(0, Math.round(+b.totalPages || 0)),
      addedAt: typeof b.addedAt === 'string' ? b.addedAt : now,
      updatedAt: typeof b.updatedAt === 'string' ? b.updatedAt : now,
      needsInfo: !!b.needsInfo,
      reads: reads
    };
  }
  function newBook(fields, opts) { return sanitize(Object.assign({ id: uid() }, fields || {}), opts); }
  function bookKey(b) { return b.isbn ? 'i:' + b.isbn : 't:' + norm(b.title) + '|' + norm(b.author); }

  /* ---------- Görünüm (kimin kitaplığı) ---------- */
  function inView(b, view) { return view === ALL || b.owner === view; }
  function filterBooks(books, query, status, view, reader) {
    var q = norm(query), qIsbn = cleanIsbn(query);
    return books.filter(function (b) {
      if (view && !inView(b, view)) return false;
      if (status && status !== 'all' && statusOf(b, reader) !== status) return false;
      if (!q) return true;
      if (qIsbn.length >= 4 && b.isbn && b.isbn.indexOf(qIsbn) >= 0) return true;
      return (norm(b.title) + ' ' + norm(b.author) + ' ' + norm(b.shelf)).indexOf(q) >= 0;
    }).sort(function (a, b) { return norm(a.title) < norm(b.title) ? -1 : 1; });
  }
  function counts(books, view, reader) {
    var c = { total: 0, unread: 0, reading: 0, read: 0 };
    books.forEach(function (b) { if (!view || inView(b, view)) { c.total++; c[statusOf(b, reader)]++; } });
    return c;
  }
  /** Kitabı kim okudu: [{id, name, status, read}] — kişi listesindeki herkes */
  function whoRead(book, people) {
    return (people || []).map(function (p) {
      var r = book.reads && book.reads[p.id];
      return { id: p.id, name: p.name, status: r ? r.status : 'unread', read: r || null };
    });
  }

  /* ---------- Tarama sonucu (tüm ev) ---------- */
  function lookupLocal(books, isbn13, info) {
    var exact = books.filter(function (b) { return b.isbn === isbn13; });
    if (exact.length) return { kind: 'exact', book: exact[0], copies: exact };
    if (info && info.title) {
      var sim = findSimilar(books.filter(function (b) { return b.isbn !== isbn13; }), info.title, info.author);
      if (sim.length) return { kind: 'similar', book: sim[0].book, candidates: sim.slice(0, 3).map(function (s) { return s.book; }) };
    }
    return { kind: 'none' };
  }
  /** Kaydetmeden önce evde aynı kitap var mı (ISBN ya da ad+yazar) */
  function findDuplicate(books, book) {
    var others = books.filter(function (b) { return b.id !== book.id; });
    if (book.isbn) {
      var e = others.filter(function (b) { return b.isbn === book.isbn; })[0];
      if (e) return { kind: 'isbn', book: e };
    }
    if (book.title) {
      var s = findSimilar(others, book.title, book.author, 0.95)[0];
      if (s && (authorMatches(book.author, s.book.author) || !book.author || !s.book.author)) return { kind: 'title', book: s.book };
    }
    return null;
  }

  /* ---------- İçe / dışa aktarma ---------- */
  function exportData(books, people) {
    return { app: 'kitapligim', version: 2, exportedAt: new Date().toISOString(), people: people || [], books: books };
  }
  /** opts: {people, defaultOwner, reader}. Dosyadaki kitap başı "status" (v0.1 dosyası veya Claude listesi) reader kişisine yazılır;
   *  "owner" alanı kişi adı ("Aslı", "Ortak") veya kimliği olabilir. */
  function parseImport(text, opts) {
    opts = opts || {};
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('Dosya okunamadı: geçerli bir JSON değil.'); }
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.books) ? data.books : null);
    if (!list) throw new Error('Dosyada kitap listesi bulunamadı.');
    var out = [], skipped = 0, unknownOwners = {};
    list.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') { skipped++; return; }
      var owner = null;
      var ownerRaw = raw.owner != null ? raw.owner : (raw.sahip != null ? raw.sahip : null);
      if (ownerRaw) {
        owner = (typeof ownerRaw === 'string' && /^[a-z0-9-]+$/.test(ownerRaw) && (ownerRaw === SHARED || isPerson(opts.people, ownerRaw))) ? ownerRaw : personIdByName(opts.people, ownerRaw);
        if (!owner) unknownOwners[String(ownerRaw)] = 1;
      }
      var f = {
        id: typeof raw.id === 'string' ? raw.id : undefined,
        isbn: raw.isbn || raw.isbn13 || raw.ISBN || null,
        title: raw.title || raw.baslik || raw.ad || '',
        author: raw.author || raw.yazar || (Array.isArray(raw.authors) ? raw.authors.join(', ') : ''),
        owner: owner || undefined, shelf: raw.shelf || raw.raf || '', cover: raw.cover,
        totalPages: raw.totalPages || raw.pageCount, addedAt: raw.addedAt, updatedAt: raw.updatedAt,
        reads: raw.reads && typeof raw.reads === 'object' ? raw.reads : undefined
      };
      V1_READ_FIELDS.forEach(function (k) { if (raw[k] !== undefined && !raw.reads) f[k] = raw[k]; });
      if (raw.not && !raw.reads) f.note = raw.not;
      Object.keys(f).forEach(function (k) { if (f[k] === undefined) delete f[k]; });
      if (!f.title && !f.isbn) { skipped++; return; }
      var b = sanitize(f, { migrateTo: opts.reader || 'berat', defaultOwner: opts.defaultOwner || SHARED });
      b.ownerFromFile = !!owner;
      if (!b.title) b.needsInfo = true;
      out.push(b);
    });
    return { books: out, skipped: skipped, unknownOwners: Object.keys(unknownOwners), people: Array.isArray(data.people) ? data.people : null };
  }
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
  function mergeRead(a, b) {
    if (!a) return b ? JSON.parse(JSON.stringify(b)) : null;
    if (!b) return a;
    var m = Object.assign({}, a);
    ['readDate', 'note'].forEach(function (k) { if (!m[k] && b[k]) m[k] = b[k]; });
    if (!m.rating && b.rating) m.rating = b.rating;
    if (STATUS_RANK[b.status] > STATUS_RANK[m.status]) m.status = b.status;
    var seen = {}, log = [];
    (a.log || []).concat(b.log || []).forEach(function (e) {
      var k = e.date + '|' + e.page;
      if (!seen[k]) { seen[k] = 1; log.push({ date: e.date, page: e.page }); }
    });
    m.log = log; recomputeLog(m);
    if (!log.length) m.currentPage = Math.max(a.currentPage || 0, b.currentPage || 0);
    return m;
  }
  /** a: mevcut, b: gelen. Mevcut sahibi korunur (gelen dosyada sahip açıkça yazılmışsa ve mevcut "ortak" ise gelen yazılır). */
  function mergeBook(a, b) {
    var m = Object.assign({}, a);
    ['isbn', 'title', 'author', 'shelf', 'cover'].forEach(function (k) { if (!m[k] && b[k]) m[k] = b[k]; });
    if (!m.totalPages && b.totalPages) m.totalPages = b.totalPages;
    if (b.ownerFromFile && m.owner === SHARED && b.owner !== SHARED) m.owner = b.owner;
    m.reads = Object.assign({}, a.reads || {});
    Object.keys(b.reads || {}).forEach(function (pid) { m.reads[pid] = mergeRead(m.reads[pid], b.reads[pid]); });
    m.needsInfo = !m.title;
    m.updatedAt = new Date().toISOString();
    delete m.ownerFromFile;
    return m;
  }
  function applyImport(existing, incoming, mode) {
    var strip = function (b) { var c = Object.assign({}, b); delete c.ownerFromFile; return c; };
    if (mode === 'replace') {
      var seenR = {}, outR = [];
      incoming.forEach(function (b) {
        var k = bookKey(b);
        if (seenR[k] != null) outR[seenR[k]] = mergeBook(outR[seenR[k]], b);
        else { seenR[k] = outR.length; outR.push(strip(b)); }
      });
      return { books: outR, added: outR.length, merged: 0, changed: outR };
    }
    var list = existing.slice(), added = 0, merged = 0, changed = [];
    planImport(list, incoming).forEach(function (p) {
      if (p.kind === 'dup') return;
      if (p.match) {
        var i = list.indexOf(p.match), m = mergeBook(p.match, p.book);
        list[i] = m; changed.push(m); merged++;
      } else { var nb = strip(p.book); list.push(nb); changed.push(nb); added++; }
    });
    return { books: list, added: added, merged: merged, changed: changed };
  }

  /* ---------- Ev kodu ---------- */
  var CODE_ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  function newHouseCode(rand) {
    rand = rand || function (n) {
      var a = new Uint32Array(n); globalThis.crypto.getRandomValues(a); return Array.from(a);
    };
    return 'KTP' + rand(16).map(function (x) { return CODE_ALPHA[x % CODE_ALPHA.length]; }).join('');
  }
  function formatHouseCode(id) { return id ? id.slice(0, 3) + '-' + id.slice(3).match(/.{1,4}/g).join('-') : ''; }
  /** Kullanıcının yazdığı/okuttuğu kodu (tire, boşluk, küçük harf, O/0 karışıklığı) kimliğe çevirir. */
  function parseHouseCode(s) {
    s = String(s || '').toUpperCase().replace(/^.*#EV=/, '').replace(/[^A-Z0-9]/g, '');
    if (!/^KTP/.test(s)) s = 'KTP' + s;
    var body = s.slice(3);
    if (body.length !== 16) return null;
    for (var i = 0; i < body.length; i++) if (CODE_ALPHA.indexOf(body[i]) < 0) return null;
    return s;
  }

  return {
    STATUS: STATUS, STATUS_LABEL: STATUS_LABEL, SHARED: SHARED, ALL: ALL, DEFAULT_PEOPLE: DEFAULT_PEOPLE,
    cleanIsbn: cleanIsbn, toIsbn13: toIsbn13, isValidIsbn13: isValidIsbn13, formatIsbn: formatIsbn,
    norm: norm, titleSimilarity: titleSimilarity, authorMatches: authorMatches, findSimilar: findSimilar, possessive: possessive,
    today: today, fmtDate: fmtDate,
    personName: personName, isPerson: isPerson, personIdByName: personIdByName, newPersonId: newPersonId,
    emptyRead: emptyRead, sanitizeRead: sanitizeRead, readOf: readOf, statusOf: statusOf,
    recomputeLog: recomputeLog, addLogEntry: addLogEntry, removeLogEntry: removeLogEntry, progress: progress, setStatus: setStatus,
    newBook: newBook, sanitize: sanitize, bookKey: bookKey,
    inView: inView, filterBooks: filterBooks, counts: counts, whoRead: whoRead,
    lookupLocal: lookupLocal, findDuplicate: findDuplicate,
    exportData: exportData, parseImport: parseImport, planImport: planImport, mergeBook: mergeBook, applyImport: applyImport,
    newHouseCode: newHouseCode, formatHouseCode: formatHouseCode, parseHouseCode: parseHouseCode
  };
});
