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
  /* ---------- Kitapçı sonucu ile eşleştirme (v0.3.2) ---------- */
  function levRatio(a, b) {
    if (a === b) return 1;
    if (!a.length || !b.length) return 0;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return 1 - prev[b.length] / Math.max(a.length, b.length);
  }
  /** Raf sırtındaki ad ile kitapçıdaki ad: parantez içi ekler atılır, alt küme kabul edilmez
   *  ("Çözüm Bakanlığı" ≠ "Çözüm Bakanlığı ve Kaybolan Van Gogh"). */
  function matchTitleSim(spine, cand) {
    var a = norm(spine), b = norm(String(cand || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
    if (!a || !b) return 0;
    if (a === b) return 1;
    // seri numarası farklıysa (Unicorn Günlüğü 3 ≠ Unicorn Günlüğü 5) aynı kitap değildir
    var na = (a.match(/\d+/g) || []).join(','), nb = (b.match(/\d+/g) || []).join(',');
    var numCap = na && nb && na !== nb ? 0.5 : 1;
    var A = a.split(' '), B = b.split(' '), setB = {}, inter = 0, seen = {};
    B.forEach(function (t) { setB[t] = 1; });
    A.forEach(function (t) { if (!seen[t]) { seen[t] = 1; if (setB[t]) inter++; } });
    var jac = inter / (Object.keys(seen).length + Object.keys(setB).length - inter);
    return Math.min(numCap, Math.max(jac, levRatio(a, b)));
  }
  /** cands: aracıdan gelen sonuçlar (sırası kitapçının sırası).
   *  → {cls:'ok'|'check'|'none', best, scores:[{i,title,author,score}]} */
  function classifyMatch(spine, cands) {
    cands = cands || [];
    var scored = cands.map(function (c, i) {
      var t = matchTitleSim(spine.title, c.title), am = authorMatches(spine.author, c.author);
      return { i: i, title: t, author: am, score: t + (am === true ? 0.2 : am === false ? -0.3 : 0) - i * 0.001 };
    }).sort(function (x, y) { return y.score - x.score; });
    var top = scored[0];
    if (!top || top.title < 0.55 || (top.author === false && top.title < 0.9)) return { cls: 'none', best: -1, scores: scored };
    var ok = top.title >= 0.92 && (top.author === true || (top.author === null && top.title === 1));
    return { cls: ok ? 'ok' : 'check', best: top.i, scores: scored };
  }
  /** Seçilen kitapçı sonucunu kitaba uygula: raf ve sahip korunur, var olan değerler ezilmez. */
  function applyMatch(book, cand, books) {
    var b = JSON.parse(JSON.stringify(book));
    var isbn = cand.isbn && toIsbn13(cand.isbn);
    var taken = isbn && (books || []).some(function (x) { return x.id !== b.id && x.isbn === isbn; });
    if (isbn && !b.isbn && !taken) b.isbn = isbn;
    if (cand.title && (!b.title || matchTitleSim(b.title, cand.title) >= 0.92)) b.title = String(cand.title).replace(/\s*\((?:[^)]*(?:klasik|dizi|seri|set|kapak|baskı)[^)]*)\)\s*$/i, '').trim() || b.title;
    if (!b.author && cand.author) b.author = cand.author;
    if (!b.cover && cand.cover) b.cover = String(cand.cover).replace(/^http:/, 'https:');
    if (!b.totalPages && cand.pages) b.totalPages = +cand.pages || 0;
    if (!b.publisher && cand.publisher) b.publisher = cand.publisher;
    b.infoSource = cand.source || b.infoSource || '';
    b.needsInfo = !b.title;
    return { book: sanitize(b), isbnTaken: !!taken };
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
  function emptyRead() { return { status: 'unread', readDate: '', startedAt: '', rating: 0, note: '', review: '', reviewedAt: '', currentPage: 0, startPage: 0, log: [] }; }
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function sanitizeRead(r) {
    r = Object.assign(emptyRead(), r || {});
    if (STATUS.indexOf(r.status) < 0) r.status = 'unread';
    r.rating = Math.max(0, Math.min(5, Math.round(+r.rating || 0)));
    r.currentPage = Math.max(0, Math.round(+r.currentPage || 0));
    r.startPage = Math.max(0, Math.round(+r.startPage || 0));
    r.note = String(r.note || '');
    r.readDate = DATE_RE.test(r.readDate || '') ? r.readDate : '';
    r.startedAt = DATE_RE.test(r.startedAt || '') ? r.startedAt : '';
    r.reviewedAt = DATE_RE.test(r.reviewedAt || '') ? r.reviewedAt : '';
    r.review = String(r.review || '').slice(0, 2000);
    if (!Array.isArray(r.log)) r.log = [];
    r.log = r.log.filter(function (e) { return e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && isFinite(+e.page); })
      .map(function (e, i) { return { date: e.date, page: +e.page, seq: i }; });
    recomputeLog(r);
    return { status: r.status, readDate: r.readDate, startedAt: r.startedAt, rating: r.rating, note: r.note, review: r.review, reviewedAt: r.reviewedAt,
      currentPage: r.currentPage, startPage: r.startPage, log: r.log };
  }
  function isEmptyRead(r) { return !r || (r.status === 'unread' && !r.readDate && !r.rating && !r.note && !r.review && !r.currentPage && !(r.log && r.log.length)); }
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
    if (!read.startedAt || (date && date < read.startedAt)) read.startedAt = date || today();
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
    if (status === 'reading' && !read.startedAt) read.startedAt = today();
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
      publisher: String(b.publisher || '').trim().slice(0, 120),
      infoSource: String(b.infoSource || '').slice(0, 40),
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
  function exportData(books, people, wishes, goals) {
    return { app: 'kitapligim', version: 3, exportedAt: new Date().toISOString(), people: people || [], goals: goals || {}, wishes: wishes || [], books: books };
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
    var wishes = Array.isArray(data.wishes) ? data.wishes.filter(function (w) { return w && (w.title || w.isbn); }).map(sanitizeWish) : [];
    return { books: out, skipped: skipped, unknownOwners: Object.keys(unknownOwners), people: Array.isArray(data.people) ? data.people : null,
      wishes: wishes, goals: data.goals && typeof data.goals === 'object' ? data.goals : null };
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
    ['readDate', 'note', 'review', 'reviewedAt', 'startedAt'].forEach(function (k) { if (!m[k] && b[k]) m[k] = b[k]; });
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


  /* ---------- İstek listesi (kişiye özel) ---------- */
  function sanitizeWish(w) {
    w = w || {};
    var now = new Date().toISOString();
    return {
      id: typeof w.id === 'string' && w.id ? w.id.slice(0, 40) : 'w' + uid().slice(1),
      person: typeof w.person === 'string' && /^[a-z0-9-]{1,40}$/.test(w.person) ? w.person : 'berat',
      isbn: w.isbn ? toIsbn13(w.isbn) : null,
      title: String(w.title || '').trim(), author: String(w.author || '').trim(),
      note: String(w.note || '').slice(0, 300), cover: typeof w.cover === 'string' && /^(https:\/\/|data:image\/)/.test(w.cover) ? w.cover : '',
      addedAt: typeof w.addedAt === 'string' ? w.addedAt : now
    };
  }
  function newWish(fields) { return sanitizeWish(Object.assign({}, fields || {}, { id: null })); }
  /** Okutulan kitap/başlık kimin istek listesinde? (ISBN ya da ad+yazar) */
  function findWishes(wishes, isbn, info) {
    return (wishes || []).filter(function (w) {
      if (isbn && w.isbn && w.isbn === isbn) return true;
      if (info && info.title && w.title && titleSimilarity(info.title, w.title) >= 0.75 && authorMatches(info.author, w.author) !== false) return true;
      return false;
    });
  }
  /** İstek evde var mı? → {kind:'exact'|'similar', book} | null */
  function wishInHouse(books, w) {
    var r = lookupLocal(books, w.isbn || '-', { title: w.title, author: w.author });
    return r.kind === 'none' ? null : r;
  }
  /** Kapaktan okunan adla tüm evde arama (barkodun karşılığı bulunamadığında). */
  function searchByTitle(books, title, author) {
    if (!title || tokens(title).length === 0) return null;
    var s = findSimilar(books, title, author || '', 0.7);
    return s.length ? s[0].book : null;
  }

  /* ---------- İstatistik ve hedef (kişiye özel, yıllık) ---------- */
  function yearStats(books, pid, year) {
    var y = String(year), finished = [], monthly = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], pages = 0, days = {}, ratings = [], authors = {};
    books.forEach(function (b) {
      var r = b.reads && b.reads[pid]; if (!r) return;
      var loggedThisYear = 0;
      (r.log || []).forEach(function (e) { if (e.date.slice(0, 4) === y) { pages += e.pages; loggedThisYear += e.pages; if (e.pages) days[e.date] = 1; } });
      if (r.status === 'read' && r.readDate && r.readDate.slice(0, 4) === y) {
        finished.push(b); monthly[+r.readDate.slice(5, 7) - 1]++;
        if (!(r.log && r.log.length) && b.totalPages) pages += b.totalPages; // günlüksüz bitirilen kitap: sayfa sayısı
        if (r.rating) ratings.push(r.rating);
        if (b.author) authors[b.author] = (authors[b.author] || 0) + 1;
      }
    });
    var top = Object.keys(authors).sort(function (a, b) { return authors[b] - authors[a]; })[0];
    var longest = finished.slice().sort(function (a, b) { return (b.totalPages || 0) - (a.totalPages || 0); })[0];
    var nDays = Object.keys(days).length;
    return {
      finished: finished.length, monthly: monthly, pages: pages,
      perReadDay: nDays ? Math.round(pages / nDays) : null, readDays: nDays,
      avgRating: ratings.length ? Math.round(ratings.reduce(function (s, x) { return s + x; }, 0) / ratings.length * 10) / 10 : null,
      topAuthor: top ? { name: top, count: authors[top] } : null,
      longest: longest && longest.totalPages ? { title: longest.title, pages: longest.totalPages } : null
    };
  }
  function goalProgress(stats, goal, now) {
    now = now || new Date();
    if (!goal) return null;
    var monthsLeft = 12 - now.getMonth() - (now.getDate() > 15 ? 1 : 0);
    var left = Math.max(0, goal - stats.finished);
    return { goal: goal, done: stats.finished, percent: Math.min(100, Math.round(stats.finished * 100 / goal)), left: left,
      perMonth: monthsLeft > 0 ? Math.ceil(left / monthsLeft) : left, reached: stats.finished >= goal };
  }

  /* ---------- Haftalık okuma ve aile akışı ---------- */
  function isoDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function weekStart(dateStr) { // Pazartesi
    var d = new Date(dateStr + 'T12:00:00'), wd = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - wd); return isoDate(d);
  }
  function addDays(dateStr, n) { var d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDate(d); }
  /** Kişinin o haftaki okuması: 7 gün × sayfa, toplam, okunan kitaplar */
  function weekly(books, pid, start) {
    var days = [], idx = {}, total = 0, titles = {};
    for (var i = 0; i < 7; i++) { var ds = addDays(start, i); idx[ds] = i; days.push({ date: ds, pages: 0 }); }
    books.forEach(function (b) {
      var r = b.reads && b.reads[pid]; if (!r) return;
      (r.log || []).forEach(function (e) {
        if (idx[e.date] !== undefined && e.pages) { days[idx[e.date]].pages += e.pages; total += e.pages; titles[b.title || '(adsız)'] = (titles[b.title || '(adsız)'] || 0) + e.pages; }
      });
    });
    return { start: start, days: days, total: total, books: Object.keys(titles).sort(function (a, b) { return titles[b] - titles[a]; }) };
  }
  /** Aile akışı: başladı / bitirdi (+yorum) / yorum / istek / haftalık okuma / hedefe ulaştı — tarihe göre yeniden eskiye */
  function feed(books, wishes, people, goals, todayStr, opts) {
    opts = opts || {};
    todayStr = todayStr || today();
    var ev = [], since = addDays(todayStr, -(opts.days || 60));
    (people || []).forEach(function (p) {
      var finishedByYear = {};
      books.forEach(function (b) {
        var r = b.reads && b.reads[p.id]; if (!r) return;
        if (r.status === 'read' && r.readDate) {
          (finishedByYear[r.readDate.slice(0, 4)] = finishedByYear[r.readDate.slice(0, 4)] || []).push(r.readDate);
          if (r.readDate >= since) ev.push({ type: 'finished', pid: p.id, date: r.readDate, book: b, rating: r.rating, review: r.review });
        }
        if (r.startedAt && r.startedAt >= since && (r.status === 'reading' || (r.readDate && r.readDate > r.startedAt))) ev.push({ type: 'started', pid: p.id, date: r.startedAt, book: b });
        if (r.review && r.reviewedAt && r.reviewedAt >= since && !(r.status === 'read' && r.readDate === r.reviewedAt)) ev.push({ type: 'review', pid: p.id, date: r.reviewedAt, book: b, rating: r.rating, review: r.review });
      });
      Object.keys(finishedByYear).forEach(function (y) {
        var g = goals && goals[p.id] && goals[p.id][y], dates = finishedByYear[y].sort();
        if (g && dates.length >= g && dates[g - 1] >= since) ev.push({ type: 'goal', pid: p.id, date: dates[g - 1], goal: g, year: y });
      });
      var ws = weekStart(todayStr);
      [ws, addDays(ws, -7)].forEach(function (s, k) {
        var w = weekly(books, p.id, s);
        if (w.total) ev.push({ type: 'week', pid: p.id, date: k === 0 ? todayStr : addDays(s, 6), week: w, current: k === 0 });
      });
    });
    (wishes || []).forEach(function (w) { var d = (w.addedAt || '').slice(0, 10); if (d >= since) ev.push({ type: 'wish', pid: w.person, date: d, wish: w }); });
    var order = { week: 0, goal: 1, finished: 2, review: 3, started: 4, wish: 5 };
    return ev.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : order[a.type] - order[b.type]; }).slice(0, opts.limit || 80);
  }
  function relDay(dateStr, todayStr) {
    todayStr = todayStr || today();
    var d = Math.round((new Date(todayStr + 'T12:00:00') - new Date(dateStr + 'T12:00:00')) / 86400000);
    if (d <= 0) return 'Bugün'; if (d === 1) return 'Dün'; if (d < 7) return d + ' gün önce';
    if (d < 14) return '1 hafta önce'; if (d < 60) return Math.floor(d / 7) + ' hafta önce';
    return fmtDate(dateStr);
  }
  /** Bilgisi eksik kitaplar (Claude'a gönderilecek liste) */
  function missingInfo(books) {
    return books.filter(function (b) { return b.needsInfo || !b.title || !b.author; });
  }


  /* ---------- Günlük sayfa hedefi (ör. öğretmenin belirlediği 20 sayfa) ---------- */
  var DEFAULT_DAILY = { ayca: 20 };
  function dailyGoalOf(goals, pid) {
    var g = goals && goals[pid] && goals[pid].daily;
    if (g === undefined || g === null) return DEFAULT_DAILY[pid] || 0;
    return Math.max(0, +g || 0);
  }
  /** Bir haftanın (Pzt–Paz) günlük hedef karnesi. Telafi: eksik sayfalar aynı hafta içinde, pazara kadar,
   *  hedefin üstünde okunan sayfalarla (en eski eksikten başlayarak) kapatılabilir.
   *  Gün durumları: ok (o gün tamam), tel (sonradan telafi), wait (eksik, hafta bitmedi), miss (eksik, hafta bitti),
   *  today (bugün, devam ediyor), future. Skor yalnızca biten günlerden: %60 tutturulan gün + %25 ortalama/hedef + %15 en uzun seri. */
  function dailyWeek(books, pid, goal, start, todayStr) {
    todayStr = todayStr || today();
    var w = weekly(books, pid, start), open = [], LBL = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
    var days = w.days.map(function (d, i) { return { date: d.date, label: LBL[i], pages: d.pages, status: 'future', short: 0 }; });
    var weekOver = addDays(start, 6) < todayStr;
    days.forEach(function (d) {
      if (d.date > todayStr) return;
      var surplus = Math.max(0, d.pages - goal);
      while (surplus > 0 && open.length) {          // fazla okuma önceki eksikleri kapatır
        var o = open[0], use = Math.min(surplus, o.short);
        o.short -= use; surplus -= use;
        if (!o.short) { o.status = 'tel'; open.shift(); }
      }
      if (d.date === todayStr) { d.status = d.pages >= goal ? 'ok' : 'today'; d.short = Math.max(0, goal - d.pages); return; }
      if (d.pages >= goal) d.status = 'ok';
      else { d.status = 'wait'; d.short = goal - d.pages; open.push(d); }
    });
    if (weekOver) open.forEach(function (d) { d.status = 'miss'; });
    var counted = days.filter(function (d) { return d.date < todayStr || (weekOver && d.date <= addDays(start, 6)); });
    if (weekOver) counted = days;
    var n = counted.length, met = counted.filter(function (d) { return d.status === 'ok' || d.status === 'tel'; }).length;
    var total = counted.reduce(function (s, d) { return s + d.pages; }, 0), run = 0, longest = 0;
    counted.forEach(function (d) { if (d.status === 'ok' || d.status === 'tel') { run++; longest = Math.max(longest, run); } else run = 0; });
    var avg = n ? total / n : 0;
    var score = n && goal ? Math.round(60 * met / n + 25 * Math.min(1, avg / goal) + 15 * longest / n) : null;
    var td = days.filter(function (d) { return d.date === todayStr; })[0];
    return {
      start: start, goal: goal, days: days, counted: n, met: met, avg: Math.round(avg), longest: longest, score: score,
      openShort: open.reduce(function (s, d) { return s + d.short; }, 0),
      today: td ? { pages: td.pages, left: Math.max(0, goal - td.pages) } : null
    };
  }
  /** Son n haftanın skorları (eskiden yeniye; son eleman bu hafta) */
  function weekScores(books, pid, goal, todayStr, n) {
    todayStr = todayStr || today(); n = n || 4;
    var ws = weekStart(todayStr), out = [], first = null;
    books.forEach(function (b) { var r = b.reads && b.reads[pid]; (r && r.log || []).forEach(function (e) { if (!first || e.date < first) first = e.date; }); });
    for (var i = n - 1; i >= 0; i--) {
      var s0 = addDays(ws, -7 * i);
      out.push(!first || addDays(s0, 6) < first ? null : dailyWeek(books, pid, goal, s0, todayStr).score); // kullanım başlamadan önceki haftalar: skor yok
    }
    return out;
  }
  /** Okuyan kişiye cesaretlendirici kısa mesaj */
  function dailyMessage(week) {
    if (!week || !week.today) return '';
    var metDays = week.days.filter(function (d) { return d.status === 'ok' || d.status === 'tel'; }).length;
    var lastDay = !week.days.some(function (d) { return d.status === 'future'; }); // bugün pazar
    var until = lastDay ? 'bugün gün bitmeden' : 'pazara kadar';
    if (week.today.left === 0 && week.openShort === 0) return 'Bugünkü hedef tamam, aferin!' + (metDays > 1 ? ' Bu hafta ' + metDays + ' gün hedef tamam.' : '');
    if (week.today.left === 0) return 'Bugünkü hedef tamam! Önceki günlerden ' + week.openShort + ' sayfa eksik var; ' + until + ' tamamlayabilirsin.';
    if (week.openShort) return 'Önceki günlerden ' + week.openShort + ' sayfa eksik; ' + until + ' fazladan okuyarak telafi edebilirsin.';
    return metDays ? 'Bu hafta ' + metDays + ' gün hedef tamam!' : 'Haftaya güzel bir başlangıç yap!';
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
    newHouseCode: newHouseCode, formatHouseCode: formatHouseCode, parseHouseCode: parseHouseCode,
    sanitizeWish: sanitizeWish, newWish: newWish, findWishes: findWishes, wishInHouse: wishInHouse, searchByTitle: searchByTitle,
    yearStats: yearStats, goalProgress: goalProgress, weekStart: weekStart, addDays: addDays, weekly: weekly, feed: feed, relDay: relDay,
    missingInfo: missingInfo, matchTitleSim: matchTitleSim, classifyMatch: classifyMatch, applyMatch: applyMatch, dailyGoalOf: dailyGoalOf, dailyWeek: dailyWeek, weekScores: weekScores, dailyMessage: dailyMessage
  };
});
