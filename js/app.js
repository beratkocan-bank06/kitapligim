/* Kitaplığım v0.2 – arayüz */
(function () {
  'use strict';
  var C = self.Core, VERSION = '0.2.0';
  var LS_VIEW = 'kitapligim.view', LS_ME = 'kitapligim.me';
  var S = {
    books: [], people: C.DEFAULT_PEOPLE.slice(), view: null, me: null,
    filter: 'all', query: '',
    edit: null,                 // {book, isNew, from, reader, touched:{}}
    scanMode: 'single', scanBusy: false, lastCode: '', lastCodeAt: 0, result: null, cand: '', candAt: 0, badReads: 0,
    batchStatus: 'unread', batchOwner: null, batch: [],
    importMode: 'merge', pending: null,
    ocr: null                   // {from, lines, mode, sel:{title:[], author:[]}, title, author, thumb}
  };
  var $ = function (id) { return document.getElementById(id); };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  var ICON = {
    x: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    ok: '<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>',
    no: '<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 16.5v.5"/></svg>',
    q: '<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 16.5v.5"/></svg>',
    star: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
    cam: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    check: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  };
  var COLORS = ['#1F5F4F', '#9A4A0B', '#1D4E89', '#7A3E8E', '#8A6A0B', '#2F6F8F'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg, ms) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }
  function show(id) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === id); });
    window.scrollTo(0, 0);
  }
  function current() { var v = document.querySelector('.view.active'); return v ? v.id : ''; }

  /* ---------- kişiler ---------- */
  function name(id) { return C.personName(S.people, id); }
  function isPerson(id) { return C.isPerson(S.people, id); }
  function reader() { return isPerson(S.view) ? S.view : S.me; }
  function ownerDefault() { return S.view === C.ALL || !S.view ? (S.me || C.SHARED) : S.view; }
  function color(id) {
    var i = S.people.findIndex(function (p) { return p.id === id; });
    return i < 0 ? '#5C5B55' : COLORS[i % COLORS.length];
  }
  function libraryTitle(view) {
    if (view === C.ALL) return 'Evin kitaplığı';
    if (view === C.SHARED) return 'Ortak kitaplık';
    return C.possessive(name(view)) + ' kitaplığı';
  }
  function ownerPhrase(owner) { return owner === C.SHARED ? 'Ortak kitaplıkta' : C.possessive(name(owner)) + ' kitaplığında'; }
  function ownerOptions() { return S.people.map(function (p) { return p.id; }).concat([C.SHARED]); }
  function ownerSeg(current, attr) {
    var opts = ownerOptions();
    return '<div class="seg" style="grid-template-columns:repeat(' + opts.length + ',minmax(0,1fr))">' + opts.map(function (id) {
      return '<button type="button" ' + attr + ' data-owner="' + esc(id) + '" class="own' + (id === current ? ' on' : '') + '">' + esc(name(id)) + '</button>';
    }).join('') + '</div>';
  }

  /* ---------- ortak parçalar ---------- */
  function coverHtml(b, lg) {
    var cls = 'cover' + (lg ? ' lg' : '');
    return b && b.cover ? '<img class="' + cls + '" src="' + esc(b.cover) + '" alt="" loading="lazy">' : '<div class="' + cls + '" aria-hidden="true"></div>';
  }
  function badge(status, text) { return '<span class="badge ' + status + '">' + esc(text || C.STATUS_LABEL[status]) + '</span>'; }
  function displayTitle(b) { return b.title || (b.isbn ? 'ISBN ' + C.formatIsbn(b.isbn) : '(adsız)'); }
  function seg(current, attr) {
    return '<div class="seg">' + C.STATUS.map(function (s) {
      return '<button type="button" ' + attr + ' data-status="' + s + '" class="' + (s === current ? 'on' : '') + '">' + C.STATUS_LABEL[s] + '</button>';
    }).join('') + '</div>';
  }
  function save(b, rdr) { return Store.put(b, rdr || null); }
  function findBook(id) { return S.books.filter(function (x) { return x.id === id; })[0]; }
  function whoReadHtml(b) {
    var rows = C.whoRead(b, S.people).map(function (w) {
      var r = w.read, extra = '';
      if (w.status === 'reading' && r && r.currentPage) extra = ' · s. ' + r.currentPage;
      if (w.status === 'read' && r && r.readDate) extra = ' · ' + C.fmtDate(r.readDate).slice(3);
      return '<div class="wr"><span>' + esc(w.name) + '</span>' + badge(w.status, C.STATUS_LABEL[w.status] + extra) + '</div>';
    }).join('');
    return '<div class="group">' + rows + '</div>';
  }

  /* ================= LİSTE ================= */
  function renderList() {
    $('who-title').textContent = libraryTitle(S.view);
    var rdr = reader(), c = C.counts(S.books, S.view, rdr);
    $('stats').innerHTML = [
      ['all', '', c.total, S.view === C.ALL ? 'Evde' : 'Kitap'], ['read', 'g', c.read, 'Okundu'],
      ['reading', 'b', c.reading, 'Okuyor'], ['unread', 'o', c.unread, 'Okunmadı']
    ].map(function (x) {
      return '<button class="stat ' + x[1] + '" data-filter="' + x[0] + '"><b>' + x[2] + '</b><span>' + x[3] + '</span></button>';
    }).join('');
    $('sub').textContent = (S.view === C.ALL ? '' : 'Evde toplam ' + S.books.length + ' kitap · ') + 'Okuma durumları: ' + name(rdr) +
      (Store.mode === 'cloud' ? (Store.pending ? ' · eşitleniyor…' : ' · eşitlendi') : '');
    document.querySelectorAll('#pills button').forEach(function (b) { b.classList.toggle('on', b.dataset.filter === S.filter); });
    var list = C.filterBooks(S.books, S.query, S.filter, S.view, rdr);
    $('books').innerHTML = list.map(function (b) {
      var st = C.statusOf(b, rdr), r = b.reads[rdr];
      var p = st === 'reading' && r ? C.progress(r, b.totalPages) : null;
      var sub = [b.author || (b.needsInfo ? 'Bilgi eksik' : '')];
      if (S.view === C.ALL || S.view === C.SHARED) sub.push(name(b.owner));
      else if (b.shelf) sub.push(b.shelf);
      return '<li><button class="book" data-open="' + esc(b.id) + '">' + coverHtml(b) +
        '<div class="bmeta"><div class="bt">' + esc(displayTitle(b)) + '</div><div class="ba">' + esc(sub.filter(Boolean).join(' · ')) + '</div>' +
        (p && p.percent != null ? '<div class="bar"><i style="width:' + p.percent + '%"></i></div>' : '') +
        '</div>' + badge(st) + '</button></li>';
    }).join('');
    var any = S.books.some(function (b) { return C.inView(b, S.view); });
    $('empty').hidden = any;
    if (any && !list.length) $('books').innerHTML = '<li class="muted center small" style="padding:30px">Sonuç yok.</li>';
  }

  /* ---------- kişi seçici ---------- */
  function openWho(first) {
    var rows = S.people.map(function (p) {
      var n = S.books.filter(function (b) { return b.owner === p.id; }).length;
      return [p.id, p.name, n + ' kitap', color(p.id), p.name.charAt(0).toLocaleUpperCase('tr-TR')];
    });
    if (!first) {
      rows.push([C.SHARED, 'Ortak', S.books.filter(function (b) { return b.owner === C.SHARED; }).length + ' kitap · herkesin', '#5C5B55', 'O']);
      rows.push([C.ALL, 'Tüm ev', S.books.length + ' kitap', '#1B1B19', '∑']);
    }
    $('who-head').textContent = first ? 'Bu telefonu kim kullanıyor?' : 'Kimin kitaplığı?';
    $('who-list').innerHTML = rows.map(function (r) {
      return '<button data-pick="' + esc(r[0]) + '"><span class="av" style="background:' + r[3] + '">' + esc(r[4]) + '</span>' +
        '<span class="nm"><b>' + esc(r[1]) + '</b><span>' + esc(r[2]) + '</span></span>' + (r[0] === S.view ? ICON.check : '') + '</button>';
    }).join('');
    $('who-note').textContent = first ? 'Sonradan başlığa dokunarak değiştirebilirsiniz.' : 'Seçim bu telefonda hatırlanır. Okuma durumları seçilen kişiye göre gösterilir ve kaydedilir.';
    $('who').hidden = false;
  }
  function pickView(id) {
    S.view = id; lsSet(LS_VIEW, id);
    if (isPerson(id)) { S.me = id; lsSet(LS_ME, id); }
    $('who').hidden = true; S.filter = 'all'; renderList();
  }

  /* ================= DÜZENLEME / DETAY ================= */
  function openEdit(book, isNew, from) {
    S.edit = { book: JSON.parse(JSON.stringify(book)), isNew: !!isNew, from: from || 'list', reader: reader(), touched: {} };
    renderEdit(); show('v-edit');
  }
  function collectForm() {
    if (!S.edit) return;
    var b = S.edit.book, r = C.readOf(b, S.edit.reader);
    document.querySelectorAll('#edit-form [data-f]').forEach(function (el) { b[el.dataset.f] = el.value; });
    document.querySelectorAll('#edit-form [data-r]').forEach(function (el) {
      if (r[el.dataset.r] !== el.value) { r[el.dataset.r] = el.value; S.edit.touched[S.edit.reader] = 1; }
    });
  }
  function renderEdit() {
    var E = S.edit, b = E.book, rid = E.reader, r = C.readOf(b, rid), p = C.progress(r, b.totalPages);
    var h = '<div class="edit-head"><label class="cover-btn">' + coverHtml(b, true) +
      '<small>Kapak fotoğrafı</small><input type="file" accept="image/*" capture="environment" id="cover-input" hidden></label>' +
      '<div class="fields">' +
      '<label class="field">Kitap adı<input data-f="title" value="' + esc(b.title) + '"></label>' +
      '<label class="field">Yazar<input data-f="author" value="' + esc(b.author) + '"></label>' +
      '<button type="button" class="chip-btn" data-act="ocr-from-edit">' + ICON.cam + ' Kapaktan oku</button>' +
      '</div></div>' +
      '<div class="two-col"><label class="field">ISBN<input data-f="isbn" inputmode="numeric" value="' + esc(b.isbn || '') + '" placeholder="isteğe bağlı"></label>' +
      '<label class="field">Sayfa sayısı<input data-f="totalPages" inputmode="numeric" value="' + (b.totalPages || '') + '"></label></div>' +
      '<div class="lbl">Kimin kitabı?</div>' + ownerSeg(b.owner, 'data-edit-owner') +
      '<label class="field">Raf yeri<input data-f="shelf" value="' + esc(b.shelf) + '" placeholder="örn. Salon 3. raf"></label>' +
      '<div class="lbl">Okuma bilgisi</div><div class="tabs">' + S.people.map(function (pp) {
        return '<button type="button" data-reader="' + esc(pp.id) + '" class="' + (pp.id === rid ? 'on' : '') + '">' + esc(pp.name) +
          '<span class="dot ' + C.statusOf(b, pp.id) + '"></span></button>';
      }).join('') + '</div>' + seg(r.status, 'data-edit-status');

    if (r.status === 'reading' || r.log.length) {
      h += '<div class="card"><div class="prog-top"><div style="font-weight:600">Kaldığı sayfa</div><div class="muted"><b>' + p.current + '</b>' +
        (p.total ? ' / ' + p.total : '') + '</div></div>' +
        (p.percent != null ? '<div class="pbar"><i style="width:' + p.percent + '%"></i></div>' : '') +
        '<div class="muted small">' + (p.percent != null ? '%' + p.percent : 'Sayfa sayısını girerseniz yüzde görünür') +
        (p.avgPerDay != null ? ' · okunan günlerde ortalama ' + p.avgPerDay + ' sayfa' : '') + '</div></div>';
      if (r.status === 'reading') {
        h += '<div class="card"><div style="font-weight:600">Yeni okuma kaydı · ' + esc(name(rid)) + '</div><div class="two-col">' +
          '<label class="field">Tarih<input type="date" id="new-date" value="' + C.today() + '"></label>' +
          '<label class="field">Kaldığı sayfa<input id="new-page" inputmode="numeric" placeholder="' + (p.current ? p.current + '’den sonra' : 'örn. 25') + '"></label></div>' +
          '<div class="small" style="color:var(--blue)" id="new-calc">Bu kayıtta okunan sayfa otomatik hesaplanır.</div>' +
          '<button type="button" class="btn-blue" data-act="add-log">Kaydı ekle</button></div>';
      }
      if (r.log.length) {
        h += '<div class="lbl">Okuma günlüğü · ' + esc(name(rid)) + '</div><ul class="log">' + r.log.slice().reverse().map(function (e, ri) {
          var i = r.log.length - 1 - ri;
          return '<li><span class="d">' + C.fmtDate(e.date) + '</span><span class="p">s. ' + e.page + '</span><span class="n">+' + e.pages + ' sayfa</span>' +
            '<button type="button" class="x" data-del-log="' + i + '" aria-label="Kaydı sil">' + ICON.x + '</button></li>';
        }).join('') + '</ul>';
      }
    }
    h += '<div class="group">' +
      '<label class="grow-row">Okuma tarihi<input type="date" data-r="readDate" value="' + esc(r.readDate) + '"></label>' +
      '<div class="grow-row">Puan<div class="stars" role="group" aria-label="Puan">' + [1, 2, 3, 4, 5].map(function (n) {
        return '<button type="button" data-star="' + n + '" class="' + (n <= r.rating ? 'on' : '') + '" aria-label="' + n + ' yıldız">' + ICON.star + '</button>';
      }).join('') + '</div></div></div>' +
      '<label class="field">Not · ' + esc(name(rid)) + '<textarea data-r="note">' + esc(r.note) + '</textarea></label>' +
      '<button type="button" class="btn-primary" data-act="save-book">Kaydet</button>' +
      (E.isNew ? '' : '<button type="button" class="danger" data-act="delete-book">Kitabı evden sil</button>');
    $('edit-form').innerHTML = h;
    $('edit-back').textContent = '‹ ' + libraryTitle(S.view);
  }
  function onEditClick(e) {
    var t = e.target.closest('button'); if (!t) return;
    var E = S.edit;
    if (t.dataset.editStatus !== undefined && t.dataset.status) {
      collectForm(); C.setStatus(C.readOf(E.book, E.reader), t.dataset.status, +E.book.totalPages || 0); E.touched[E.reader] = 1; renderEdit(); return;
    }
    if (t.dataset.editOwner !== undefined && t.dataset.owner) { collectForm(); E.book.owner = t.dataset.owner; renderEdit(); return; }
    if (t.dataset.reader) { collectForm(); E.reader = t.dataset.reader; renderEdit(); return; }
    if (t.dataset.star) {
      collectForm(); var r = C.readOf(E.book, E.reader), n = +t.dataset.star;
      r.rating = r.rating === n ? 0 : n; E.touched[E.reader] = 1; renderEdit(); return;
    }
    if (t.dataset.delLog !== undefined) { collectForm(); C.removeLogEntry(C.readOf(E.book, E.reader), +t.dataset.delLog); E.touched[E.reader] = 1; renderEdit(); }
  }
  function addLog() {
    collectForm();
    var E = S.edit, r = C.readOf(E.book, E.reader);
    var d = $('new-date').value || C.today(), pg = parseInt($('new-page').value, 10);
    if (!(pg >= 0)) { toast('Kaldığı sayfayı yazın'); return; }
    var tp = parseInt(E.book.totalPages, 10) || 0;
    if (tp && pg > tp) { toast('Sayfa, kitabın sayfa sayısından büyük olamaz'); return; }
    C.addLogEntry(r, d, pg); E.touched[E.reader] = 1;
    if (tp && pg >= tp && confirm(name(E.reader) + ' kitabı bitirdi. "Okundu" olarak işaretlensin mi?')) { C.setStatus(r, 'read'); r.readDate = d; }
    renderEdit();
  }
  function saveEdit() {
    collectForm();
    var E = S.edit, b = E.book;
    if (b.isbn && !C.toIsbn13(b.isbn)) { toast('ISBN geçersiz görünüyor; kontrol edin veya boş bırakın'); return; }
    if (!String(b.title).trim()) { toast('Kitap adı gerekli'); return; }
    b = C.sanitize(b); b.needsInfo = false;
    var dup = C.findDuplicate(S.books, b);
    if (dup && !confirm('Dikkat: bu kitap evde zaten var – ' + ownerPhrase(dup.book.owner) + ' ("' + dup.book.title + '"). Yine de ayrı kayıt olarak kaydedilsin mi?')) return;
    var touched = Object.keys(E.touched);
    save(b, !E.isNew && touched.length <= 1 ? (touched[0] || E.reader) : null).then(function () {
      toast(E.isNew ? 'Eklendi: ' + ownerPhrase(b.owner) : 'Kaydedildi');
      var from = E.from; S.edit = null;
      if (from === 'scan') resumeScan(true); else { renderList(); show('v-list'); }
    }).catch(function (e) { toast('Kaydedilemedi: ' + e.message); });
  }
  function deleteEdit() {
    var b = S.edit.book;
    if (!confirm('"' + displayTitle(b) + '" evin kitaplığından silinsin mi? Bu, eşitlenen tüm telefonlardan silinir ve geri alınamaz.')) return;
    Store.remove(b.id).then(function () { S.edit = null; toast('Silindi'); renderList(); show('v-list'); });
  }
  function readCover(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = 360, sc = Math.min(1, max / Math.max(img.width, img.height));
          var cv = document.createElement('canvas'); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          res(cv.toDataURL('image/jpeg', 0.75));
        };
        img.onerror = rej; img.src = fr.result;
      };
      fr.onerror = rej; fr.readAsDataURL(file);
    });
  }

  /* ================= TARAMA ================= */
  var HINT_SINGLE = 'Kitabın arkasındaki barkodu çerçeveye getirin', HINT_BATCH = 'Okunan her barkod bip sesiyle listeye eklenir';
  function startScan(mode) {
    S.scanMode = mode; S.scanBusy = false; S.result = null; S.lastCode = ''; S.cand = ''; S.badReads = 0;
    if (mode === 'batch') { S.batch = []; S.batchOwner = ownerDefault(); }
    $('cam-title').textContent = mode === 'batch' ? 'Toplu tarama' : 'Barkod okut';
    $('cam-hint').textContent = mode === 'batch' ? HINT_BATCH : HINT_SINGLE;
    $('frame').classList.remove('warn');
    show('v-scan'); renderSheet(); camOn();
  }
  function camOn() {
    Scanner.start($('video'), onCode).catch(function (e) { $('cam-hint').textContent = e.message; $('frame').classList.add('warn'); });
  }
  /** Tarama ekranına sonucu silmeden döner (kapaktan okuma / detaydan dönüş). */
  function resumeScan(next) {
    show('v-scan'); if (next) nextCode(); else renderSheet(); camOn();
  }
  function closeScan() { Scanner.stop(); renderList(); show('v-list'); }

  function onCode(raw, trusted) {
    var now = Date.now(), isbn = C.toIsbn13(raw);
    if (!isbn) {
      if (++S.badReads >= 4) { $('cam-hint').textContent = 'Barkod net okunamıyor. Telefonu barkoda paralel tutup biraz uzaklaştırın.'; $('frame').classList.add('warn'); }
      if (trusted) toast('Geçerli bir ISBN değil');
      return;
    }
    S.badReads = 0;
    if (!trusted) {
      if (S.cand !== isbn || now - S.candAt > 2000) { S.cand = isbn; S.candAt = now; return; }
      S.candAt = now;
    }
    if (isbn === S.lastCode && now - S.lastCodeAt < 2500) return;
    S.lastCode = isbn; S.lastCodeAt = now;
    $('frame').classList.remove('warn');
    $('cam-hint').textContent = S.scanMode === 'batch' ? HINT_BATCH : HINT_SINGLE;
    if (S.scanMode === 'batch') return onBatchCode(isbn);
    if (S.scanBusy) return;
    S.scanBusy = true; Scanner.beep();
    handleSingle(isbn);
  }
  function handleSingle(isbn) {
    var local = C.lookupLocal(S.books, isbn, null);
    if (local.kind === 'exact') { S.result = { isbn: isbn, kind: 'exact', book: local.book, copies: local.copies }; renderSheet(); return; }
    S.result = { isbn: isbn, kind: 'loading' }; renderSheet();
    Lookup.lookupIsbn(isbn).then(function (res) {
      if (!S.result || S.result.isbn !== isbn) return;
      var info = res.info, r = C.lookupLocal(S.books, isbn, info);
      S.result = { isbn: isbn, kind: r.kind, book: r.book, info: info || null, lookup: res,
        draft: { title: info ? info.title : '', author: info ? info.author : '', status: 'unread', owner: ownerDefault() } };
      renderSheet();
    });
  }
  function lookupMsg(r) {
    var L = r.lookup || {};
    if (r.info) return 'Bilgiler ' + esc(r.info.source || 'internetten') + ' kaynağından geldi, düzeltebilirsin';
    if (L.status === 'notfound') return 'İnternette bu kitabın kaydı yok. Adı ve yazarı kapaktan okutun veya yazın.';
    if (L.status === 'error') return 'Bilgi kaynaklarına ulaşılamadı (' + esc(L.detail || 'bağlantı') + '). Adı ve yazarı kapaktan okutun veya yazın.';
    return 'İnternet yok. Adı ve yazarı kapaktan okutun veya yazın.';
  }
  function bookInfo(b, isbn) {
    return '<div class="binfo">' + coverHtml(b, true) + '<div><div class="t">' + esc(displayTitle(b)) + '</div><div class="a">' + esc(b.author) + '</div>' +
      (isbn ? '<div class="i">ISBN ' + C.formatIsbn(isbn) + '</div>' : '') + '</div></div>';
  }
  function renderSheet() {
    var sh = $('sheet');
    if (S.scanMode === 'batch') return renderBatchSheet();
    var r = S.result;
    if (!r) { sh.innerHTML = '<div class="banner wait"><div><b>Barkod bekleniyor…</b><span>Okutulan kitap evdeki tüm kitaplıklarda aranır.</span></div></div>'; return; }
    if (r.kind === 'loading') { sh.innerHTML = '<div class="banner wait"><div><b>Evde yok, bilgiler aranıyor…</b><span>ISBN ' + C.formatIsbn(r.isbn) + '</span></div></div>'; return; }
    var h = '', rdr = reader();
    if (r.kind === 'exact') {
      var b = r.book, where = r.copies.map(function (x) { return ownerPhrase(x.owner) + (x.shelf ? ' · ' + x.shelf : ''); }).join('; ');
      h += '<div class="banner ok">' + ICON.ok + '<div><b>Bu kitap evde var – almayın</b><span>' + esc(where) + '</span></div></div>' +
        bookInfo(b, b.isbn) + '<div class="lbl">Kim okudu?</div>' + whoReadHtml(b) +
        '<div class="lbl">' + esc(name(rdr)) + ' için durum</div>' + seg(C.statusOf(b, rdr), 'data-quick-status') +
        '<div class="actions"><button class="btn-ghost" data-act="result-detail">Detay</button><button class="btn-dark" data-act="next-code">Sonraki barkod</button></div>';
    } else if (r.kind === 'similar') {
      var s = r.book;
      h += '<div class="banner maybe">' + ICON.q + '<div><b>Evde muhtemelen var</b><span>Aynı ad ve yazar, farklı baskı · ' + esc(ownerPhrase(s.owner)) + '</span></div></div>' +
        bookInfo(s, s.isbn) + '<div class="muted small">Okutulan: ' + esc(r.info.title) + (r.info.author ? ' · ' + esc(r.info.author) : '') + ' · ISBN ' + C.formatIsbn(r.isbn) + '</div>' +
        '<div class="lbl">Kim okudu?</div>' + whoReadHtml(s) +
        '<div class="actions"><button class="btn-ghost" data-act="add-anyway">Yeni kitap ekle</button><button class="btn-dark" data-act="next-code">Sonraki barkod</button></div>';
    } else {
      var d = r.draft, info = r.info;
      h += '<div class="banner no">' + ICON.no + '<div><b>Bu kitap evde yok</b><span>' + lookupMsg(r) + '</span></div></div>' +
        '<div class="binfo">' + coverHtml(info, false) + '<div class="fields">' +
        '<label class="field">Kitap adı<input id="d-title" value="' + esc(d.title) + '"></label>' +
        '<label class="field">Yazar<input id="d-author" value="' + esc(d.author) + '"></label>' +
        '<button type="button" class="chip-btn" data-act="ocr-from-scan">' + ICON.cam + ' Kapaktan oku</button></div></div>' +
        '<div class="muted small">ISBN ' + C.formatIsbn(r.isbn) + (info && info.totalPages ? ' · ' + info.totalPages + ' sayfa' : '') + '</div>' +
        '<div class="lbl">Kimin kitabı?</div>' + ownerSeg(d.owner, 'data-draft-owner') +
        '<div class="lbl">' + esc(name(rdr)) + ' için durum</div>' + seg(d.status, 'data-draft-status') +
        '<div class="actions"><button class="btn-ghost" data-act="next-code">Ekleme</button><button class="btn-primary grow" data-act="add-draft">Kütüphaneye ekle</button></div>';
    }
    sh.innerHTML = h;
  }
  function draftFromInputs() {
    var r = S.result; if (!r || !r.draft) return;
    if ($('d-title')) r.draft.title = $('d-title').value;
    if ($('d-author')) r.draft.author = $('d-author').value;
  }
  function nextCode() { S.result = null; S.scanBusy = false; S.lastCode = ''; S.cand = ''; renderSheet(); }
  function addDraft() {
    draftFromInputs();
    var r = S.result, d = r.draft, rdr = reader();
    var b = C.newBook({ isbn: r.isbn, title: d.title, author: d.author, owner: d.owner, totalPages: r.info ? r.info.totalPages : 0, cover: r.info ? r.info.cover : '' });
    if (d.status !== 'unread') C.setStatus(C.readOf(b, rdr), d.status, b.totalPages);
    if (!b.title) b.needsInfo = true;
    var dup = b.title ? C.findDuplicate(S.books, b) : null;
    if (dup && !confirm('Dikkat: aynı ad ve yazarla bir kitap evde var – ' + ownerPhrase(dup.book.owner) + '. Yine de eklensin mi?')) return;
    save(b).then(function () { toast('Eklendi: ' + ownerPhrase(b.owner)); nextCode(); });
  }
  function addAnyway() {
    var r = S.result;
    S.result = Object.assign({}, r, { kind: 'none', draft: { title: r.info.title, author: r.info.author, status: 'unread', owner: ownerDefault() } });
    renderSheet();
  }

  /* ---------- toplu ---------- */
  function onBatchCode(isbn) {
    if (S.batch.some(function (x) { return x.isbn === isbn; })) return;
    Scanner.beep();
    var ex = S.books.filter(function (b) { return b.isbn === isbn; })[0];
    if (ex) { S.batch.unshift({ isbn: isbn, id: ex.id, existed: true }); renderSheet(); toast('Zaten evde: ' + displayTitle(ex) + ' · ' + ownerPhrase(ex.owner)); return; }
    var b = C.newBook({ isbn: isbn, needsInfo: true, owner: S.batchOwner });
    if (S.batchStatus !== 'unread') C.setStatus(C.readOf(b, reader()), S.batchStatus);
    S.batch.unshift({ isbn: isbn, id: b.id, existed: false });
    save(b).then(function () { renderSheet(); return Lookup.lookupIsbn(isbn); }).then(function (res) {
      var info = res && res.info, cur = info && findBook(b.id);
      if (!cur) return;
      cur = JSON.parse(JSON.stringify(cur));
      cur.title = cur.title || info.title; cur.author = cur.author || info.author;
      cur.totalPages = cur.totalPages || info.totalPages || 0; cur.cover = cur.cover || info.cover || '';
      cur.needsInfo = !cur.title;
      return save(cur).then(renderSheet);
    });
  }
  function renderBatchSheet() {
    var added = S.batch.filter(function (x) { return !x.existed; }).length;
    var rows = S.batch.map(function (x) {
      var b = findBook(x.id); if (!b) return '';
      return '<li><div class="bmeta"><div class="bt">' + esc(b.title || 'Bilgi aranıyor…') + '</div><div class="ba">' +
        esc(x.existed ? ownerPhrase(b.owner) : (b.author || ('ISBN ' + C.formatIsbn(b.isbn)))) + '</div></div>' +
        (x.existed ? '<span class="badge gray">Zaten var</span>' : '<button class="x" data-undo="' + esc(x.id) + '" aria-label="Geri al">' + ICON.x + '</button>') + '</li>';
    }).join('');
    $('sheet').innerHTML = '<div class="lbl">Bu turdaki kitaplar kimin?</div>' + ownerSeg(S.batchOwner, 'data-batch-owner') +
      '<div class="lbl">' + esc(name(reader())) + ' için durum</div>' + seg(S.batchStatus, 'data-batch-status') +
      '<div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:17px">Eklenenler</b><span class="muted">' + added + ' kitap</span></div>' +
      '<ul class="batch-list">' + (rows || '<li class="muted small">Henüz barkod okutulmadı.</li>') + '</ul>' +
      '<p class="muted small" style="margin:0">Bilgisi bulunamayanları sonra listede açıp “Kapaktan oku” ile tamamlayabilirsiniz.</p>' +
      '<button class="btn-dark" data-act="close-scan">Bitir</button>';
  }
  function onSheetClick(e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.dataset.undo) {
      var id = t.dataset.undo;
      return Store.remove(id).then(function () { S.batch = S.batch.filter(function (x) { return x.id !== id; }); renderSheet(); });
    }
    if (t.dataset.owner && t.dataset.batchOwner !== undefined) { S.batchOwner = t.dataset.owner; return renderSheet(); }
    if (t.dataset.owner && t.dataset.draftOwner !== undefined) { draftFromInputs(); S.result.draft.owner = t.dataset.owner; return renderSheet(); }
    if (t.dataset.status && t.dataset.batchStatus !== undefined) { S.batchStatus = t.dataset.status; return renderSheet(); }
    if (t.dataset.status && t.dataset.draftStatus !== undefined) { draftFromInputs(); S.result.draft.status = t.dataset.status; return renderSheet(); }
    if (t.dataset.status && t.dataset.quickStatus !== undefined) {
      var rdr = reader(), b = JSON.parse(JSON.stringify(S.result.book));
      C.setStatus(C.readOf(b, rdr), t.dataset.status, b.totalPages);
      return save(b, rdr).then(function () { S.result.book = findBook(b.id) || b; toast(name(rdr) + ': ' + C.STATUS_LABEL[t.dataset.status]); renderSheet(); });
    }
  }

  /* ================= KAPAKTAN OKUMA ================= */
  function startOcr(from) {
    if (from === 'scan') { draftFromInputs(); Scanner.stop(); } else collectForm();
    S.ocr = { from: from, lines: [], mode: 'title', sel: { title: [], author: [] }, title: '', author: '' };
    var inp = $('ocr-file'); inp.value = ''; inp.click(); // iOS: kamera/foto seçici doğrudan açılır
  }
  function onOcrFile(file) {
    var O = S.ocr; if (!O || !file) return;
    O.thumb = URL.createObjectURL(file);
    O.busy = true; O.progress = 'Yazı okuma modülü hazırlanıyor…';
    renderOcr(); show('v-ocr');
    Ocr.readLines(file, function (st, pr) {
      O.progress = st === 'Okunuyor' ? 'Yazılar okunuyor… %' + Math.round(pr * 100) : (/load|initializ/i.test(st) ? 'Yazı okuma modülü hazırlanıyor (ilk seferde ~5 MB)…' : O.progress);
      var el = $('ocr-progress'); if (el) el.textContent = O.progress;
    }).then(function (res) {
      O.busy = false; O.lines = res.lines; O.ms = res.ms;
      if (!O.title && O.from === 'scan' && S.result && S.result.draft) { O.title = S.result.draft.title; O.author = S.result.draft.author; }
      if (!O.title && O.from === 'edit' && S.edit) { O.title = S.edit.book.title; O.author = S.edit.book.author; }
      renderOcr();
    }).catch(function (e) { O.busy = false; O.error = e.message; renderOcr(); });
  }
  function renderOcr() {
    var O = S.ocr, h = '';
    h += '<div class="ocr-top">' + (O.thumb ? '<img class="cover lg" src="' + O.thumb + '" alt="">' : '') +
      '<div class="muted small">Önce aşağıdan ne seçtiğinizi belirleyin, sonra satırlara dokunun. Birden çok satır sırayla birleşir. Fotoğraf telefonda okunur, hiçbir yere gönderilmez.</div></div>';
    if (O.busy) h += '<div class="banner wait"><div><b id="ocr-progress">' + esc(O.progress) + '</b><span>Bu birkaç saniye sürebilir.</span></div></div>';
    else if (O.error) h += '<div class="banner no">' + ICON.no + '<div><b>Okunamadı</b><span>' + esc(O.error) + '</span></div></div>';
    else {
      h += '<div class="seg two"><button type="button" data-ocr-mode="title" class="' + (O.mode === 'title' ? 'on' : '') + '">Kitap adı</button>' +
        '<button type="button" data-ocr-mode="author" class="' + (O.mode === 'author' ? 'on' : '') + '">Yazar</button></div>';
      h += O.lines.length ? '<div class="chips">' + O.lines.map(function (l, i) {
        var cls = O.sel.title.indexOf(i) >= 0 ? 'ct' : O.sel.author.indexOf(i) >= 0 ? 'ca' : '';
        return '<button type="button" class="chip ' + cls + '" data-chip="' + i + '">' + esc(l.text) + '</button>';
      }).join('') + '</div>' : '<p class="muted small">Okunabilir yazı bulunamadı. İç kapağı (künye sayfası) çekmeyi deneyin.</p>';
      h += '<div class="group"><label class="grow-row">Kitap adı<input id="o-title" value="' + esc(O.title) + '"></label>' +
        '<label class="grow-row">Yazar<input id="o-author" value="' + esc(O.author) + '"></label></div>' +
        '<p class="muted small" style="margin:0">Eksik ya da hatalı okunan kelimeyi kutuda düzeltebilirsiniz. Süslü kapaklarda iç kapak daha iyi okunur.</p>';
    }
    h += '<div class="actions"><button type="button" class="btn-ghost" data-act="ocr-again">Yeni fotoğraf</button>' +
      '<button type="button" class="btn-primary grow" data-act="ocr-use"' + (O.busy ? ' disabled' : '') + '>Kullan</button></div>';
    $('ocr-body').innerHTML = h;
  }
  function onOcrClick(e) {
    var t = e.target.closest('button'); if (!t || !S.ocr) return;
    var O = S.ocr;
    if (t.dataset.ocrMode) { syncOcrInputs(); O.mode = t.dataset.ocrMode; renderOcr(); return; }
    if (t.dataset.chip !== undefined) {
      syncOcrInputs();
      var i = +t.dataset.chip, other = O.mode === 'title' ? 'author' : 'title', list = O.sel[O.mode];
      O.sel[other] = O.sel[other].filter(function (x) { return x !== i; });
      var k = list.indexOf(i); if (k >= 0) list.splice(k, 1); else list.push(i);
      ['title', 'author'].forEach(function (m) {
        if (O.sel[m].length || m === O.mode || m === other) {
          var txt = O.sel[m].map(function (j) { return O.lines[j].text; }).join(' ');
          if (O.sel[m].length) O[m] = Ocr.titleCase(txt); else if (m === O.mode) O[m] = '';
        }
      });
      if (O.mode === 'title' && O.sel.title.length && !O.sel.author.length && list.length === 1) O.mode = 'author'; // ilk seçimden sonra yazara geç
      renderOcr();
    }
  }
  function syncOcrInputs() { if ($('o-title')) { S.ocr.title = $('o-title').value; S.ocr.author = $('o-author').value; } }
  function useOcr() {
    syncOcrInputs();
    var O = S.ocr; S.ocr = null;
    if (O.from === 'scan') {
      if (S.result && S.result.draft) { if (O.title) S.result.draft.title = O.title; if (O.author) S.result.draft.author = O.author; }
      resumeScan(false);
    } else if (S.edit) {
      if (O.title) S.edit.book.title = O.title; if (O.author) S.edit.book.author = O.author;
      renderEdit(); show('v-edit');
    }
  }
  function cancelOcr() {
    var O = S.ocr; S.ocr = null;
    if (O && O.from === 'scan') resumeScan(false); else if (S.edit) { renderEdit(); show('v-edit'); } else show('v-list');
  }

  /* ================= AYARLAR: EŞİTLEME, AİLE, YEDEK ================= */
  function renderSettings() {
    var h = '';
    if (!Store.syncAvailable()) {
      h = '<div class="note-box">Eşitleme henüz kurulmadı. Kurulduğunda evdeki tüm telefonlar aynı listeyi görür ve kitapçıda çapraz kontrol tüm evde yapılır. Kurulum: KURULUM.md › 6. bölüm.</div>';
    } else if (Store.mode !== 'cloud') {
      h = '<div class="note-box">Bu telefon henüz bir eve bağlı değil. Evde ilk kez kuruyorsanız <b>Yeni ev oluştur</b>, başka telefon zaten kurduysa <b>Ev koduyla katıl</b> deyin.</div>' +
        '<div class="group"><button class="row-btn" data-act="house-create"><span class="t">Yeni ev oluştur</span><span class="s">Bu telefondaki kitaplar evin listesine yüklenir</span></button>' +
        '<button class="row-btn" data-act="house-join"><span class="t">Ev koduyla katıl</span><span class="s">Diğer telefondaki QR’ı okutun veya kodu yazın</span></button></div>';
    } else {
      var hid = Store.houseId(), st = Store.lastError ? ['no', 'Eşitleme hatası: ' + Store.lastError] :
        Store.pending ? ['wait', 'Eşitleniyor… (internet gelince tamamlanır)'] : Store.fromCache ? ['wait', 'Çevrimdışı · bağlantı gelince eşitlenir'] : ['ok', 'Eşitleme açık · son: ' + (Store.lastSync ? Store.lastSync.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '—')];
      h = '<div class="banner ' + st[0] + '"><div><b>' + esc(st[1]) + '</b><span>' + S.books.length + ' kitap · ' + S.people.length + ' kişi</span></div></div>' +
        '<div class="qr-card"><div id="qr"></div><div class="muted small">Ev kodu</div><div class="code">' + esc(C.formatHouseCode(hid)) + '</div>' +
        '<div class="small center">Diğer telefonda: Ayarlar › <b>Ev koduyla katıl</b> › bu QR’ı okutun. Google hesabı gerekmez.</div></div>' +
        '<p class="muted small">Kodu bilen evin kitap listesini görebilir; yalnızca aileyle paylaşın.</p>' +
        '<button class="danger" data-act="house-leave">Bu telefonu evden ayır</button>';
    }
    $('sync-box').innerHTML = h;
    if (Store.mode === 'cloud' && self.qrcode && $('qr')) {
      var q = self.qrcode(0, 'M'); q.addData(Store.houseId()); q.make();
      $('qr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    }
    $('people-box').innerHTML = S.people.map(function (p) {
      return '<button class="row-btn row" data-rename="' + esc(p.id) + '"><span class="av" style="background:' + color(p.id) + '">' + esc(p.name.charAt(0)) + '</span>' +
        '<span class="t">' + esc(p.name) + '</span><span class="s">' + S.books.filter(function (b) { return b.owner === p.id; }).length + ' kitap · adı değiştir</span></button>';
    }).join('') + '<button class="row-btn" data-act="person-add"><span class="t">+ Kişi ekle</span></button>';
    var missing = S.books.filter(function (b) { return b.isbn && (b.needsInfo || !b.title || !b.author || !b.totalPages); }).length;
    $('missing-info').textContent = missing ? missing + ' kitapta eksik bilgi var · internetten aranır' : 'Eksik bilgisi olan kitap yok';
    DB.getMeta('lastBackup').then(function (lb) {
      $('backup-info').innerHTML = 'Son yedek dosyası: <b>' + (lb ? C.fmtDate(lb) : 'hiç alınmadı') + '</b>.' +
        (Store.mode === 'cloud' ? ' Eşitleme açıkken liste bulutta da durur; yine de ara sıra yedek almanız iyi olur.' : ' Veriler yalnızca bu telefonda; ayda bir yedek alın.');
    });
    document.querySelectorAll('#import-mode button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === S.importMode); });
    $('version').textContent = 'Kitaplığım v' + VERSION + (Store.mode === 'cloud' ? ' · eşitleme açık' : '');
  }
  function houseCreate() {
    if (!confirm('Yeni ev oluşturulsun mu? Bu telefondaki ' + S.books.length + ' kitap evin listesine yüklenecek.')) return;
    toast('Ev oluşturuluyor…');
    Store.createHouse().then(function () { toast('Ev oluşturuldu. Diğer telefonlarda QR’ı okutun.', 4000); renderSettings(); })
      .catch(function (e) { toast('Oluşturulamadı: ' + e.message, 5000); });
  }
  function houseJoinOpen() {
    show('v-join'); $('join-hint').textContent = 'Diğer telefondaki ev kodu QR’ını çerçeveye getirin';
    Scanner.start($('join-video'), function (txt) {
      var id = C.parseHouseCode(txt); if (!id) return;
      Scanner.stop(); Scanner.beep(); houseJoin(id);
    }, { qr: true }).catch(function (e) { $('join-hint').textContent = e.message; });
  }
  function houseJoin(id) {
    $('join-hint').textContent = 'Eve bağlanılıyor…';
    Store.joinHouse(id).then(function (res) {
      toast('Eve katıldınız. ' + (res.added ? res.added + ' kitabınız evin listesine eklendi' : 'Evin listesi yüklendi') + (res.merged ? ', ' + res.merged + ' kitap zaten vardı (birleştirildi)' : '') + '.', 5000);
      if (!S.me || !isPerson(S.me)) openWho(true);
      renderList(); show('v-list');
    }).catch(function (e) { $('join-hint').textContent = 'Katılınamadı: ' + e.message; toast('Katılınamadı: ' + e.message, 5000); });
  }
  function houseLeave() {
    if (!confirm('Bu telefon evden ayrılsın mı? Evin listesinin bir kopyası bu telefonda kalır ama artık eşitlenmez.')) return;
    Store.leaveHouse().then(function () { toast('Evden ayrıldınız'); renderSettings(); });
  }
  function personRename(id) {
    var p = S.people.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var v = prompt('Yeni ad:', p.name); if (!v || !v.trim()) return;
    Store.setPeople(S.people.map(function (x) { return x.id === id ? { id: x.id, name: v.trim() } : x; })).then(renderSettings);
  }
  function personAdd() {
    var v = prompt('Eklenecek kişinin adı:'); if (!v || !v.trim()) return;
    var list = S.people.concat([{ id: C.newPersonId(S.people, v), name: v.trim() }]);
    Store.setPeople(list).then(renderSettings);
  }
  function doExport() {
    var data = JSON.stringify(C.exportData(S.books, S.people), null, 1), fname = 'kitaplarim-' + C.today() + '.json', file = null;
    try { file = new File([data], fname, { type: 'application/json' }); } catch (e) {}
    var done = function () { DB.setMeta('lastBackup', C.today()).then(renderSettings); };
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Kitaplığım yedeği' }).then(done).catch(function (e) { if (e && e.name !== 'AbortError') download(data, fname, done); });
    } else download(data, fname, done);
  }
  function download(data, fname, done) {
    var url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    var a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('Dosya hazırlandı: ' + fname); done();
  }
  function onImportFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      S.pending = { text: String(fr.result), name: file.name, owner: ownerDefault() };
      try { planPending(); renderImport(); show('v-import'); } catch (e) { toast(e.message, 4000); }
      $('import-file').value = '';
    };
    fr.readAsText(file);
  }
  function planPending() {
    var P = S.pending, parsed = C.parseImport(P.text, { people: S.people, defaultOwner: P.owner, reader: reader() });
    P.books = parsed.books; P.skipped = parsed.skipped; P.unknown = parsed.unknownOwners;
    P.plan = S.importMode === 'replace' ? parsed.books.map(function (b) { return { book: b, kind: b.isbn ? 'new' : 'new-noisbn' }; }) : C.planImport(S.books, parsed.books);
  }
  function renderImport() {
    var P = S.pending, n = { new: 0, exists: 0, noisbn: 0, dup: 0 };
    P.plan.forEach(function (p) { if (p.kind === 'new') n.new++; else if (p.kind === 'exists') n.exists++; else if (p.kind === 'dup') n.dup++; else n.noisbn++; });
    $('imp-file').textContent = P.name + ' · ' + P.books.length + ' kitap' + (P.skipped ? ' · ' + P.skipped + ' satır atlandı' : '') +
      (S.importMode === 'replace' ? ' · TAMAMEN DEĞİŞTİR: evdeki ' + S.books.length + ' kitap silinecek' : '');
    $('imp-stats').innerHTML = '<div class="stat g"><b>' + n.new + '</b><span>Yeni</span></div><div class="stat"><b>' + n.exists + '</b><span>Evde var</span></div>' +
      '<div class="stat o"><b>' + n.noisbn + '</b><span>ISBN\'siz</span></div><div class="stat"><b>' + n.dup + '</b><span>Dosyada tekrar</span></div>';
    $('imp-owner').innerHTML = '<div class="lbl">Dosyada sahibi yazılmamış kitaplar kimin?</div>' + ownerSeg(P.owner, 'data-imp-owner') +
      (P.unknown.length ? '<p class="small" style="color:var(--orange)">Tanınmayan sahip adı: ' + esc(P.unknown.join(', ')) + ' – bu kitaplar seçilen kişiye yazılır.</p>' : '');
    var tag = { 'new': ['Yeni', 'read'], exists: ['Evde var', 'gray'], 'new-noisbn': ['ISBN yok', 'unread'], dup: ['Tekrar', 'gray'] };
    $('imp-list').innerHTML = P.plan.map(function (p) {
      var b = p.book, t = tag[p.kind];
      var where = p.kind === 'exists' && p.match ? ownerPhrase(p.match.owner) : name(b.owner);
      return '<li><div class="bmeta"><div class="bt">' + esc(displayTitle(b)) + '</div><div class="ba">' + esc(b.author) + ' · ' + esc(where) + (b.shelf ? ' · ' + esc(b.shelf) : '') +
        '</div></div><span class="badge ' + t[1] + '">' + t[0] + '</span></li>';
    }).join('');
    var go = S.importMode === 'replace' ? P.books.length : n.new + n.noisbn;
    $('imp-go').textContent = S.importMode === 'replace' ? go + ' kitapla değiştir' : (go ? go + ' kitabı ekle' + (n.exists ? ', ' + n.exists + ' kitabı birleştir' : '') : (n.exists ? n.exists + ' kitabı birleştir' : 'Eklenecek kitap yok'));
    $('imp-go').disabled = !go && !n.exists;
  }
  function doImport() {
    var P = S.pending;
    if (S.importMode === 'replace' && !confirm('Evdeki ' + S.books.length + ' kitap silinip dosyadaki ' + P.books.length + ' kitap yüklenecek. Eşitleme açıksa tüm telefonlarda değişir. Emin misiniz?')) return;
    var res = C.applyImport(S.books, P.books, S.importMode);
    var peopleFromFile = null;
    try { var d = JSON.parse(P.text); if (Array.isArray(d.people) && d.version === 2) peopleFromFile = d.people; } catch (e) {}
    var addPeople = peopleFromFile ? peopleFromFile.filter(function (p) { return p && p.id && p.name && !isPerson(p.id); }) : [];
    var pp = addPeople.length ? Store.setPeople(S.people.concat(addPeople.map(function (p) { return { id: String(p.id), name: String(p.name) }; }))) : Promise.resolve();
    pp.then(function () { return Store.writeMany(res.books, res.changed, S.importMode === 'replace'); }).then(function () {
      S.pending = null;
      toast(res.added + ' kitap eklendi' + (res.merged ? ', ' + res.merged + ' kitap birleştirildi' : ''), 3500);
      S.filter = 'all'; renderList(); show('v-list');
    }).catch(function (e) { toast('İçe aktarılamadı: ' + e.message, 4000); });
  }
  function fillMissing() {
    var todo = S.books.filter(function (b) { return b.isbn && (b.needsInfo || !b.title || !b.author || !b.totalPages); });
    if (!todo.length) { toast('Eksik bilgi yok'); return; }
    if (!navigator.onLine) { toast('İnternet bağlantısı gerekli'); return; }
    var i = 0, fixed = 0;
    (function next() {
      if (i >= todo.length) { toast(fixed + ' / ' + todo.length + ' kitap tamamlandı', 3500); renderSettings(); return; }
      var b = JSON.parse(JSON.stringify(todo[i++]));
      $('missing-info').textContent = 'Aranıyor… ' + i + ' / ' + todo.length;
      Lookup.lookupIsbn(b.isbn).then(function (res) {
        var info = res.info; if (!info) return;
        var ch = false;
        ['title', 'author', 'totalPages', 'cover'].forEach(function (k) { if (!b[k] && info[k]) { b[k] = info[k]; ch = true; } });
        b.needsInfo = !b.title;
        if (ch) { fixed++; return save(b); }
      }).then(next, next);
    })();
  }

  /* ================= OLAYLAR ================= */
  var ACTIONS = {
    'scan-single': function () { startScan('single'); },
    'scan-batch': function () { $('menu').hidden = true; startScan('batch'); },
    'close-scan': closeScan, 'next-code': nextCode, 'add-draft': addDraft, 'add-anyway': addAnyway,
    'result-detail': function () { Scanner.stop(); openEdit(S.result.book, false, 'scan'); },
    'manual-isbn': function () {
      var v = prompt('ISBN numarasını yazın (10 veya 13 hane):'); if (!v) return;
      if (!C.toIsbn13(v)) { toast('Geçerli bir ISBN değil'); return; }
      S.lastCode = ''; S.scanBusy = false; onCode(v, true);
    },
    'restart-cam': function () { $('frame').classList.remove('warn'); $('cam-hint').textContent = 'Kamera yeniden başlatılıyor…'; camOn(); },
    'open-who': function () { openWho(false); },
    'close-who': function () { if (S.me) $('who').hidden = true; },
    'open-menu': function () { $('menu').hidden = false; },
    'close-menu': function () { $('menu').hidden = true; },
    'add-manual': function () { $('menu').hidden = true; openEdit(C.newBook({ owner: ownerDefault() }), true, 'list'); },
    'open-settings': function () { $('menu').hidden = true; renderSettings(); show('v-settings'); },
    'back': function () { S.edit = null; renderList(); show('v-list'); },
    'save-book': saveEdit, 'delete-book': deleteEdit, 'add-log': addLog,
    'ocr-from-scan': function () { startOcr('scan'); }, 'ocr-from-edit': function () { startOcr('edit'); },
    'ocr-again': function () { if (S.ocr) { syncOcrInputs(); var inp = $('ocr-file'); inp.value = ''; inp.click(); } },
    'ocr-use': useOcr, 'ocr-cancel': cancelOcr,
    'export': doExport, 'do-import': doImport, 'fill-missing': fillMissing,
    'house-create': houseCreate, 'house-join': houseJoinOpen, 'house-leave': houseLeave,
    'join-manual': function () {
      var v = prompt('Ev kodunu yazın (KTP-XXXX-XXXX-XXXX-XXXX):'); if (!v) return;
      var id = C.parseHouseCode(v); if (!id) { toast('Kod geçersiz. Harf ve rakamları kontrol edin.'); return; }
      Scanner.stop(); houseJoin(id);
    },
    'join-cancel': function () { Scanner.stop(); renderSettings(); show('v-settings'); },
    'person-add': personAdd
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act]');
    if (a && ACTIONS[a.dataset.act]) { e.preventDefault(); ACTIONS[a.dataset.act](); return; }
    var pick = e.target.closest('[data-pick]');
    if (pick) { pickView(pick.dataset.pick); return; }
    var rn = e.target.closest('[data-rename]');
    if (rn) { personRename(rn.dataset.rename); return; }
    var io = e.target.closest('[data-imp-owner]');
    if (io) { S.pending.owner = io.dataset.owner; planPending(); renderImport(); return; }
    var f = e.target.closest('[data-filter]');
    if (f) { S.filter = f.dataset.filter; renderList(); return; }
    var o = e.target.closest('[data-open]');
    if (o) { var b = findBook(o.dataset.open); if (b) openEdit(b, false, 'list'); return; }
    var m = e.target.closest('#import-mode button');
    if (m) { S.importMode = m.dataset.mode; renderSettings(); return; }
    if (e.target.id === 'menu') $('menu').hidden = true;
    if (e.target.id === 'who' && S.me) $('who').hidden = true;
  });
  $('edit-form').addEventListener('click', onEditClick);
  $('edit-form').addEventListener('submit', function (e) { e.preventDefault(); });
  $('edit-form').addEventListener('input', function (e) {
    if (e.target.id === 'new-page') {
      var pg = parseInt(e.target.value, 10), last = C.readOf(S.edit.book, S.edit.reader).currentPage || 0;
      $('new-calc').textContent = pg >= 0 ? 'Bu kayıtta okunan: ' + Math.max(0, pg - last) + ' sayfa' : 'Bu kayıtta okunan sayfa otomatik hesaplanır.';
    }
  });
  $('edit-form').addEventListener('change', function (e) {
    if (e.target.id === 'cover-input' && e.target.files[0]) {
      collectForm();
      readCover(e.target.files[0]).then(function (url) { S.edit.book.cover = url; renderEdit(); }).catch(function () { toast('Fotoğraf okunamadı'); });
    }
  });
  $('sheet').addEventListener('click', onSheetClick);
  $('ocr-body').addEventListener('click', onOcrClick);
  $('ocr-file').addEventListener('change', function (e) {
    if (e.target.files[0]) onOcrFile(e.target.files[0]);
    else if (S.ocr && !S.ocr.lines.length && !S.ocr.busy && current() !== 'v-ocr') cancelOcr();
  });
  $('q').addEventListener('input', function (e) { S.query = e.target.value; renderList(); });
  $('import-file').addEventListener('change', function (e) { if (e.target.files[0]) onImportFile(e.target.files[0]); });
  Scanner.setStatusHandler(function (st) { if (st === 'restart') toast('Kamera donmuştu, yeniden başlatıldı'); });
  document.addEventListener('visibilitychange', function () {
    var v = current();
    if (document.hidden) { if (v === 'v-scan' || v === 'v-join') Scanner.stop(); }
    else if (v === 'v-scan') camOn();
    else if (v === 'v-join') houseJoinOpen();
  });

  /* ================= BAŞLAT ================= */
  Store.subscribe(function (books, people) {
    S.books = books; S.people = people;
    var v = current();
    if (v === 'v-list') renderList();
    else if (v === 'v-settings') renderSettings();
    else if (v === 'v-scan' && S.scanMode === 'batch') renderSheet();
  });
  Store.init().then(function () {
    S.me = lsGet(LS_ME); S.view = lsGet(LS_VIEW);
    if (!isPerson(S.me)) S.me = null;
    if (!S.view || (S.view !== C.ALL && S.view !== C.SHARED && !isPerson(S.view))) S.view = S.me || C.ALL;
    renderList();
    if (!S.me) openWho(true);
    DB.persist();
  }).catch(function (e) { toast('Veritabanı açılamadı: ' + e.message, 5000); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  self.__app = { S: S, C: C, onCode: onCode, startScan: startScan, pickView: pickView, houseJoin: houseJoin, onOcrFile: onOcrFile, version: VERSION };
})();
