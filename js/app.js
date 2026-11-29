/* Kitaplığım v0.2 – arayüz */
(function () {
  'use strict';
  var C = self.Core, VERSION = '0.3.2';
  var LS_VIEW = 'kitapligim.view', LS_ME = 'kitapligim.me';
  var S = {
    books: [], people: C.DEFAULT_PEOPLE.slice(), view: null, me: null, wishes: [], goals: {}, goalYear: new Date().getFullYear(),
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
  var TABS = ['v-list', 'v-wish', 'v-feed', 'v-goal'];
  function show(id) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === id); v.classList.toggle('tabbed', TABS.indexOf(v.id) >= 0); });
    var tb = $('tabbar'); tb.classList.toggle('show', TABS.indexOf(id) >= 0);
    tb.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === id); });
    window.scrollTo(0, 0);
  }
  function renderTab(id) {
    id = id || current();
    if (id === 'v-list') renderList(); else if (id === 'v-wish') renderWish(); else if (id === 'v-feed') renderFeed(); else if (id === 'v-goal') renderGoal();
  }
  function stars(n) { return n ? '<span class="stars-txt">' + '★★★★★'.slice(0, n) + '<span style="opacity:.3">' + '★★★★★'.slice(0, 5 - n) + '</span></span>' : ''; }
  function avatar(pid) { var nm = name(pid); return '<span class="av" style="background:' + color(pid) + '">' + esc(nm.charAt(0).toLocaleUpperCase('tr-TR')) + '</span>'; }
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
    renderDailyBanner();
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
    if (!first && current() !== 'v-list') rows = rows; // istek/hedef: yalnız kişiler
    if (!first && current() === 'v-list') {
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
    $('who').hidden = true; S.filter = 'all'; renderTab();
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
      if ((r[el.dataset.r] || '') !== el.value) {
        r[el.dataset.r] = el.value; S.edit.touched[S.edit.reader] = 1;
        if (el.dataset.r === 'review') r.reviewedAt = el.value ? C.today() : '';
      }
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
      '<label class="field">Kısa yorum · ' + esc(name(rid)) + ' <span class="muted" style="font-weight:400">(aile akışında görünür)</span><textarea data-r="review" placeholder="Kitap hakkında birkaç cümle">' + esc(r.review) + '</textarea></label>' +
      '<label class="field">Özel not <span class="muted" style="font-weight:400">(yalnızca kayıtta)</span><textarea data-r="note" style="height:70px">' + esc(r.note) + '</textarea></label>' +
      familyReviews(b, rid) +
      '<button type="button" class="btn-primary" data-act="save-book">Kaydet</button>' +
      (E.isNew ? '' : '<button type="button" class="danger" data-act="delete-book">Kitabı evden sil</button>');
    $('edit-form').innerHTML = h;
    $('edit-back').textContent = '‹ ' + libraryTitle(S.view);
  }
  function familyReviews(b, except) {
    var rows = S.people.filter(function (p) { var r = b.reads[p.id]; return p.id !== except && r && (r.review || r.rating); }).map(function (p) {
      var r = b.reads[p.id];
      return '<div><b>' + esc(p.name) + '</b> ' + stars(r.rating) + (r.review ? ' · “' + esc(r.review) + '”' : '') + '</div>';
    });
    return rows.length ? '<div class="lbl">Ailenin yorumları</div><div class="reviews">' + rows.join('') + '</div>' : '';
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
    $('cam-title').textContent = mode === 'batch' ? 'Toplu tarama' : mode === 'wish' ? C.possessive(name(reader())) + ' istek listesine ekle' : 'Barkod okut';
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
  function closeScan() { Scanner.stop(); var back = S.scanMode === 'wish' ? 'v-wish' : 'v-list'; renderTab(back); show(back); }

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
    if (S.scanMode === 'wish') handleWishScan(isbn); else handleSingle(isbn);
  }
  function handleSingle(isbn) {
    var local = C.lookupLocal(S.books, isbn, null);
    if (local.kind === 'exact') { S.result = { isbn: isbn, kind: 'exact', book: local.book, copies: local.copies, wishes: C.findWishes(S.wishes, isbn, local.book) }; renderSheet(); return; }
    S.result = { isbn: isbn, kind: 'loading' }; renderSheet();
    Lookup.lookupAll(isbn).then(function (res) {
      if (!S.result || S.result.isbn !== isbn) return;
      var info = res.info, r = C.lookupLocal(S.books, isbn, info);
      var ws = C.findWishes(S.wishes, isbn, info);
      S.result = { isbn: isbn, kind: r.kind, book: r.book, info: info || null, lookup: res, wishes: ws, confirm: !!res.fromStore,
        draft: { title: info ? info.title : '', author: info ? info.author : '', status: 'unread', owner: ws.length ? ws[0].person : ownerDefault() } };
      renderSheet();
    });
  }
  function lookupMsg(r) {
    var L = r.lookup || {};
    if (r.info) return 'Bilgiler ' + esc(r.info.source || 'internetten') + ' kaynağından geldi, düzeltebilirsin';
    if (r.web && r.web.status === 'loading') return 'Kitapçılarda ad ile aranıyor…';
    if (L.status === 'notfound') return 'İnternette bu kitabın kaydı yok. Kapağı okutun: ad tüm evde aranır.';
    if (L.status === 'error') return 'Bilgi kaynaklarına ulaşılamadı (' + esc(L.detail || 'bağlantı') + '). Adı ve yazarı kapaktan okutun veya yazın.';
    return 'İnternet yok. Adı ve yazarı kapaktan okutun veya yazın.';
  }
  function bookInfo(b, isbn) {
    return '<div class="binfo">' + coverHtml(b, true) + '<div><div class="t">' + esc(displayTitle(b)) + '</div><div class="a">' + esc(b.author) + '</div>' +
      (isbn ? '<div class="i">ISBN ' + C.formatIsbn(isbn) + '</div>' : '') + '</div></div>';
  }
  function wishBanner(r) {
    if (!r.wishes || !r.wishes.length) return '';
    var who = r.wishes.map(function (w) { return C.possessive(name(w.person)); }).join(', ');
    var w0 = r.wishes[0];
    return '<div class="banner wish"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg><div><b>' + esc(who) + ' istek listesinde</b><span>Eklenme: ' +
      C.fmtDate(w0.addedAt.slice(0, 10)) + (w0.note ? ' · ' + esc(w0.note) : '') + '</span></div></div>';
  }
  function storeLinks(isbn, title) {
    var q = encodeURIComponent(isbn || title || '');
    return '<div class="store-links"><a href="https://www.kitapyurdu.com/index.php?route=product/search&filter_name=' + q + '" target="_blank" rel="noopener">Kitapyurdu</a>' +
      '<a href="https://www.dr.com.tr/search?q=' + q + '" target="_blank" rel="noopener">D&amp;R</a>' +
      '<a href="https://www.google.com/search?q=' + encodeURIComponent((isbn ? 'ISBN ' + isbn : title) + ' kitap') + '" target="_blank" rel="noopener">Google</a></div>';
  }
  function titleMatchBanner(r) {
    if (!r.titleSearch) return '';
    var m = r.titleSearch.book;
    if (m) return '<div class="banner ok">' + ICON.ok + '<div><b>Okunan adla evde bulundu – almayın</b><span>“' + esc(m.title) + '” · ' + esc(ownerPhrase(m.owner)) + ' (farklı baskı olabilir)</span></div></div>' + '<div class="lbl">Kim okudu?</div>' + whoReadHtml(m);
    return '<div class="banner wait"><div><b>Okunan adla da evde bulunamadı</b><span>“' + esc(r.titleSearch.title) + '”</span></div></div>';
  }
  function renderSheet() {
    var sh = $('sheet');
    if (S.scanMode === 'batch') return renderBatchSheet();
    if (S.scanMode === 'wish') return renderWishSheet();
    var r = S.result;
    if (!r) { sh.innerHTML = '<div class="banner wait"><div><b>Barkod bekleniyor…</b><span>Okutulan kitap evdeki tüm kitaplıklarda aranır.</span></div></div>'; return; }
    if (r.kind === 'loading') { sh.innerHTML = '<div class="banner wait"><div><b>Evde yok, bilgiler aranıyor…</b><span>ISBN ' + C.formatIsbn(r.isbn) + '</span></div></div>'; return; }
    var h = '', rdr = reader();
    if (r.kind === 'exact') {
      var b = r.book, where = r.copies.map(function (x) { return ownerPhrase(x.owner) + (x.shelf ? ' · ' + x.shelf : ''); }).join('; ');
      h += '<div class="banner ok">' + ICON.ok + '<div><b>Bu kitap evde var – almayın</b><span>' + esc(where) + '</span></div></div>' + wishBanner(r) +
        bookInfo(b, b.isbn) + '<div class="lbl">Kim okudu?</div>' + whoReadHtml(b) +
        '<div class="lbl">' + esc(name(rdr)) + ' için durum</div>' + seg(C.statusOf(b, rdr), 'data-quick-status') +
        '<div class="actions"><button class="btn-ghost" data-act="result-detail">Detay</button><button class="btn-dark" data-act="next-code">Sonraki barkod</button></div>';
    } else if (r.kind === 'similar') {
      var s = r.book;
      h += '<div class="banner maybe">' + ICON.q + '<div><b>Evde muhtemelen var</b><span>Aynı ad ve yazar, farklı baskı · ' + esc(ownerPhrase(s.owner)) + '</span></div></div>' + wishBanner(r) +
        bookInfo(s, s.isbn) + '<div class="muted small">Okutulan: ' + esc(r.info.title) + (r.info.author ? ' · ' + esc(r.info.author) : '') + ' · ISBN ' + C.formatIsbn(r.isbn) + '</div>' +
        '<div class="lbl">Kim okudu?</div>' + whoReadHtml(s) +
        '<div class="actions"><button class="btn-ghost" data-act="add-anyway">Yeni kitap ekle</button><button class="btn-dark" data-act="next-code">Sonraki barkod</button></div>';
    } else if (r.confirm && r.info) {
      var ci = r.info, cd = r.draft, cBuy = r.wishes && r.wishes.length ? r.wishes[0].person : null;
      h += '<div class="banner maybe">' + ICON.q + '<div><b>' + esc(ci.source) + '’da bulundu – bu kitap mı?</b><span>' +
        (r.lookup && r.lookup.fromStore ? 'Google Books ve Open Library’de kaydı yoktu' : 'Kapaktan okunan adla arandı') + '</span></div></div>' + wishBanner(r) + titleMatchBanner(r) +
        '<div class="binfo">' + coverHtml(ci, true) + '<div><div class="t">' + esc(ci.title) + '</div><div class="a">' + esc(ci.author) + '</div>' +
        '<div class="i">' + esc([ci.publisher, ci.totalPages ? ci.totalPages + ' sayfa' : ''].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="i">ISBN ' + C.formatIsbn(r.isbn) + '</div></div></div>' +
        '<div class="lbl">Kimin kitabı?</div>' + ownerSeg(cd.owner, 'data-draft-owner') +
        '<div class="lbl">' + esc(name(rdr)) + ' için durum</div>' + seg(cd.status, 'data-draft-status') +
        (cBuy ? '<button class="btn-primary" data-act="buy-wish">Satın aldım – ' + esc(C.possessive(name(cd.owner))) + ' kitaplığına ekle</button>'
          : '<button class="btn-primary" data-act="add-draft">Evet, kitaplığa ekle</button>') +
        '<div class="actions"><button class="btn-ghost grow" data-act="confirm-edit">Düzelterek ekle</button><button class="btn-ghost grow" data-act="confirm-no">' + (r.web && r.web.results.length ? 'Hayır, diğer sonuçlar' : 'Hayır, kapaktan oku') + '</button></div>' +
        '<div class="actions"><button class="btn-ghost" data-act="next-code">Ekleme</button></div>';
    } else {
      var d = r.draft, info = r.info;
      var buyFor = r.wishes && r.wishes.length ? r.wishes[0].person : null;
      var myWish = (r.wishes || []).some(function (w) { return w.person === rdr; });
      h += '<div class="banner no">' + ICON.no + '<div><b>Bu kitap evde yok</b><span>' + lookupMsg(r) + '</span></div></div>' + wishBanner(r) + titleMatchBanner(r) +
        '<div class="binfo">' + coverHtml(info, false) + '<div class="fields">' +
        '<label class="field">Kitap adı<input id="d-title" value="' + esc(d.title) + '"></label>' +
        '<label class="field">Yazar<input id="d-author" value="' + esc(d.author) + '"></label>' +
        '<button type="button" class="chip-btn" data-act="ocr-from-scan">' + ICON.cam + ' Kapaktan oku</button></div></div>' +
        '<div class="muted small">ISBN ' + C.formatIsbn(r.isbn) + (info && info.totalPages ? ' · ' + info.totalPages + ' sayfa' : '') + '</div>' +
        '<div class="lbl">Kimin kitabı?</div>' + ownerSeg(d.owner, 'data-draft-owner') +
        '<div class="lbl">' + esc(name(rdr)) + ' için durum</div>' + seg(d.status, 'data-draft-status') +
        webCandsHtml(r) +
        (!info ? '<div class="lbl">Kitapçı sitelerinde bak (Safari’de açılır)</div>' + storeLinks(r.isbn, d.title) : '') +
        (buyFor ? '<button class="btn-primary" data-act="buy-wish">Satın aldım – ' + esc(C.possessive(name(d.owner))) + ' kitaplığına ekle</button>' : '') +
        '<div class="actions"><button class="btn-ghost" data-act="next-code">Ekleme</button>' +
        (myWish || r.titleSearch && r.titleSearch.book ? '' : '<button class="btn-ghost" data-act="draft-to-wish">İstek listeme</button>') +
        (buyFor ? '' : '<button class="btn-primary grow" data-act="add-draft">' + (d.title ? 'Ekle' : 'Adsız ekle') + '</button>') + '</div>';
    }
    sh.innerHTML = h;
  }
  function webCandsHtml(r) {
    var w = r.web; if (!w || r.info) return '';
    if (w.status === 'loading') return '<div class="banner wait"><div><b>Kitapçılarda aranıyor…</b><span>D&amp;R, sonra Kitapyurdu · “' + esc(w.q) + '”</span></div></div>';
    if (!w.results.length) return '<p class="muted small">' + (w.status === 'error' ? 'Kitapçılara ulaşılamadı.' : 'Kitapçılarda “' + esc(w.q) + '” bulunamadı.') + ' Bilgileri elle yazıp ekleyebilirsiniz.</p>';
    return '<div class="lbl">Kitapçıda bulunanlar · birine dokunun</div><ul class="mini">' + w.results.slice(0, 4).map(function (c, i) {
      return '<li><button type="button" class="cand" data-web-pick="' + i + '">' + coverHtml(c) + '<span class="bmeta"><span class="bt">' + esc(c.title) + '</span><span class="ba">' +
        esc([c.author, c.publisher].filter(Boolean).join(' · ')) + '</span><span class="ba">' + esc(c.source) + '</span></span></button></li>';
    }).join('') + '</ul>';
  }
  function webSearch(R) {
    if (!Lookup.araciVar() || !R.draft.title) return;
    var q = R.draft.title, a = R.draft.author;
    R.web = { status: 'loading', q: q, results: [] };
    Lookup.storeSearch(q, a).then(function (res) {
      if (S.result !== R) return;
      R.web = { status: res.status, q: q, results: res.results || [] };
      if (current() === 'v-scan') renderSheet();
    });
  }
  function pickWeb(i) {
    var R = S.result, c = R && R.web && R.web.results[i]; if (!c) return;
    R.info = Object.assign({}, c, { isbn: R.isbn }); R.confirm = true;
    R.draft.title = c.title; R.draft.author = c.author;
    renderSheet();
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
    var b = C.newBook({ isbn: r.isbn, title: d.title, author: d.author, owner: d.owner, totalPages: r.info ? r.info.totalPages : 0, cover: r.info ? r.info.cover : '',
      publisher: r.info ? r.info.publisher : '', infoSource: r.info ? r.info.source : '' });
    if (d.status !== 'unread') C.setStatus(C.readOf(b, rdr), d.status, b.totalPages);
    if (!b.title) b.needsInfo = true;
    var dup = b.title ? C.findDuplicate(S.books, b) : null;
    if (dup && !confirm('Dikkat: aynı ad ve yazarla bir kitap evde var – ' + ownerPhrase(dup.book.owner) + '. Yine de eklensin mi?')) return;
    var bought = (r.wishes || []).filter(function (w) { return w.person === b.owner; });
    save(b).then(function () {
      bought.forEach(function (w) { Store.removeWish(w.id); });
      toast('Eklendi: ' + ownerPhrase(b.owner) + (bought.length ? ' · istek listesinden çıkarıldı' : '')); nextCode();
    });
  }
  function draftToWish() {
    draftFromInputs();
    var r = S.result, d = r.draft, rdr = reader();
    if (!d.title && !r.isbn) { toast('Önce kitabın adını yazın'); return; }
    Store.putWish(C.newWish({ person: rdr, isbn: r.isbn, title: d.title, author: d.author, cover: r.info ? r.info.cover : '' }))
      .then(function () { toast(C.possessive(name(rdr)) + ' istek listesine eklendi'); nextCode(); });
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
    save(b).then(function () { renderSheet(); return Lookup.lookupAll(isbn); }).then(function (res) {
      var info = res && res.info, cur = info && findBook(b.id);
      if (!cur) return;
      cur = JSON.parse(JSON.stringify(cur));
      cur.title = cur.title || info.title; cur.author = cur.author || info.author;
      cur.totalPages = cur.totalPages || info.totalPages || 0; cur.cover = cur.cover || info.cover || '';
      cur.publisher = cur.publisher || info.publisher || ''; cur.infoSource = cur.infoSource || info.source || '';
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
      var R = S.result;
      if (R && R.draft) {
        if (O.title) R.draft.title = O.title; if (O.author) R.draft.author = O.author;
        if (R.kind === 'none' && R.draft.title) {
          R.titleSearch = { title: R.draft.title, book: C.searchByTitle(S.books, R.draft.title, R.draft.author) };
          var more = C.findWishes(S.wishes, null, { title: R.draft.title, author: R.draft.author });
          R.wishes = (R.wishes || []).concat(more.filter(function (w) { return !(R.wishes || []).some(function (x) { return x.id === w.id; }); }));
          if (R.wishes.length && !R.titleSearch.book) R.draft.owner = R.wishes[0].person;
          if (!R.info && !R.titleSearch.book) webSearch(R);
        }
      }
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

  /* ================= İSTEK LİSTESİ ================= */
  function wishPerson() { return reader(); }
  function handleWishScan(isbn) {
    var pid = wishPerson();
    S.result = { kind: 'loading', isbn: isbn }; renderSheet();
    Lookup.lookupAll(isbn).then(function (res) {
      var info = res.info, inHouse = C.lookupLocal(S.books, isbn, info);
      S.result = { kind: 'wish', isbn: isbn, info: info, lookup: res, inHouse: inHouse.kind === 'none' ? null : inHouse,
        dupWish: S.wishes.filter(function (w) { return w.person === pid && w.isbn === isbn; })[0] || null,
        draft: { title: info ? info.title : '', author: info ? info.author : '', note: '' } };
      renderSheet();
    });
  }
  function renderWishSheet() {
    var r = S.result, sh = $('sheet'), pid = wishPerson();
    if (!r) { sh.innerHTML = '<div class="banner wish"><div><b>' + esc(C.possessive(name(pid))) + ' istek listesine eklenecek</b><span>Kitabın barkodunu okutun</span></div></div>'; return; }
    if (r.kind === 'loading') { sh.innerHTML = '<div class="banner wait"><div><b>Bilgiler aranıyor…</b><span>ISBN ' + C.formatIsbn(r.isbn) + '</span></div></div>'; return; }
    var d = r.draft, h = '';
    if (r.dupWish) h += '<div class="banner wait"><div><b>Zaten istek listesinde</b><span>' + esc(r.dupWish.title) + '</span></div></div>';
    if (r.inHouse) h += '<div class="banner ok">' + ICON.ok + '<div><b>Bu kitap zaten evde</b><span>' + esc(ownerPhrase(r.inHouse.book.owner)) + (r.inHouse.kind === 'similar' ? ' (farklı baskı)' : '') + '</span></div></div>';
    h += '<div class="banner wish"><div><b>' + esc(C.possessive(name(pid))) + ' istek listesine</b><span>' + (r.info ? 'Bilgiler ' + esc(r.info.source) + ' kaynağından geldi' : lookupMsg(r)) + '</span></div></div>' +
      '<div class="binfo">' + coverHtml(r.info, false) + '<div class="fields">' +
      '<label class="field">Kitap adı<input id="d-title" value="' + esc(d.title) + '"></label>' +
      '<label class="field">Yazar<input id="d-author" value="' + esc(d.author) + '"></label>' +
      '<label class="field">Not<input id="d-note" value="' + esc(d.note) + '" placeholder="isteğe bağlı"></label>' +
      '<button type="button" class="chip-btn" data-act="ocr-from-scan">' + ICON.cam + ' Kapaktan oku</button></div></div>' +
      (!r.info ? storeLinks(r.isbn, d.title) : '') +
      '<div class="actions"><button class="btn-ghost" data-act="close-scan">Vazgeç</button>' +
      (r.dupWish ? '' : '<button class="btn-primary grow" data-act="wish-save-scan">İstek listesine ekle</button>') + '</div>';
    sh.innerHTML = h;
  }
  function wishSaveScan() {
    var r = S.result, pid = wishPerson();
    r.draft.title = $('d-title').value.trim(); r.draft.author = $('d-author').value.trim(); r.draft.note = $('d-note').value.trim();
    if (!r.draft.title) { toast('Kitabın adını yazın veya kapaktan okutun'); return; }
    if (r.inHouse && !confirm('Bu kitap zaten evde (' + ownerPhrase(r.inHouse.book.owner) + '). Yine de istek listesine eklensin mi?')) return;
    Store.putWish(C.newWish({ person: pid, isbn: r.isbn, title: r.draft.title, author: r.draft.author, note: r.draft.note, cover: r.info ? r.info.cover : '' }))
      .then(function () { toast('İstek listesine eklendi'); Scanner.stop(); renderWish(); show('v-wish'); });
  }
  function renderWish() {
    var pid = wishPerson();
    $('wish-title').textContent = C.possessive(name(pid)) + ' istekleri';
    var list = S.wishes.filter(function (w) { return w.person === pid; }).sort(function (a, b) { return a.addedAt < b.addedAt ? 1 : -1; });
    $('wishes').innerHTML = list.map(function (w) {
      var inH = C.wishInHouse(S.books, w);
      var b = inH ? badge('read', 'Evde var · ' + name(inH.book.owner)) : badge('unread', 'Evde yok');
      return '<li class="wish-row"><div class="top-row">' + coverHtml(w) + '<div class="bmeta"><div class="bt">' + esc(w.title || ('ISBN ' + C.formatIsbn(w.isbn))) + '</div><div class="ba">' +
        esc([w.author, w.note].filter(Boolean).join(' · ')) + '</div></div>' + b + '</div><div class="acts">' +
        (inH ? '' : '<button class="buy" data-wish-buy="' + esc(w.id) + '">Satın aldım</button>') +
        '<button data-wish-del="' + esc(w.id) + '">Listeden çıkar</button></div></li>';
    }).join('');
    $('wish-empty').hidden = list.length > 0;
  }
  function wishFormSave() {
    var t = $('wf-title').value.trim(), a = $('wf-author').value.trim(), n = $('wf-note').value.trim(), pid = wishPerson();
    if (!t) { toast('Kitap adı gerekli'); return; }
    var inH = C.searchByTitle(S.books, t, a);
    if (inH && !confirm('Bu kitap zaten evde görünüyor: "' + inH.title + '" · ' + ownerPhrase(inH.owner) + '. Yine de eklensin mi?')) return;
    Store.putWish(C.newWish({ person: pid, title: t, author: a, note: n })).then(function () {
      $('wish-form').hidden = true; ['wf-title', 'wf-author', 'wf-note'].forEach(function (id) { $(id).value = ''; });
      toast('İstek listesine eklendi'); renderWish();
    });
  }
  function wishBuy(id) {
    var w = S.wishes.filter(function (x) { return x.id === id; })[0]; if (!w) return;
    if (!confirm('"' + w.title + '" satın alındı mı? ' + C.possessive(name(w.person)) + ' kitaplığına eklenip istek listesinden çıkarılacak.')) return;
    var b = C.newBook({ isbn: w.isbn, title: w.title, author: w.author, owner: w.person, cover: w.cover });
    save(b).then(function () { return Store.removeWish(w.id); }).then(function () { toast('Eklendi: ' + ownerPhrase(w.person)); renderWish(); });
  }

  /* ================= AİLE AKIŞI ================= */
  var DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  function renderFeed() {
    var ev = C.feed(S.books, S.wishes, S.people, S.goals, C.today(), { days: 60 });
    if (!ev.length) { $('feed').innerHTML = '<p class="muted center">Henüz bir şey yok. Okuma kaydı ekledikçe, kitap bitirdikçe burada görünür.</p>'; return; }
    $('feed').innerHTML = ev.map(function (e) {
      var who = '<b>' + esc(name(e.pid)) + '</b> ', t = '', extra = '';
      var bt = function (b) { return '<b>' + esc(b.title || '(adsız)') + '</b>'; };
      if (e.type === 'finished') { t = 'bitirdi: ' + bt(e.book); extra = (e.rating ? stars(e.rating) : '') + (e.review ? ' “' + esc(e.review) + '”' : ''); }
      else if (e.type === 'started') t = 'başladı: ' + bt(e.book);
      else if (e.type === 'review') { t = 'yorum yazdı: ' + bt(e.book); extra = stars(e.rating) + ' “' + esc(e.review) + '”'; }
      else if (e.type === 'wish') t = 'istek listesine ekledi: <b>' + esc(e.wish.title) + '</b>';
      else if (e.type === 'goal') t = e.year + ' hedefine ulaştı: ' + e.goal + ' kitap';
      else if (e.type === 'week') {
        var w = e.week, max = Math.max.apply(null, w.days.map(function (d) { return d.pages; })) || 1;
        t = (e.current ? 'bu hafta' : 'geçen hafta') + ' <b>' + w.total + ' sayfa</b> okudu';
        extra = '<div class="wk">' + w.days.map(function (d, i) {
          return '<div>' + (d.pages ? '<b>' + d.pages + '</b>' : '') + '<i class="' + (d.pages ? '' : 'z') + '" style="height:' + (d.pages ? Math.max(6, Math.round(d.pages / max * 40)) : 4) + 'px"></i>' + DAYS[i] + '</div>';
        }).join('') + '</div><div class="ev-books muted small">' + esc(w.books.join(', ')) + '</div>';
      }
      return '<div class="ev">' + avatar(e.pid) + '<div class="body"><div class="txt">' + who + t + '</div>' +
        (extra ? '<div class="rev">' + extra + '</div>' : '') + '<div class="when">' + (e.type === 'week' ? C.fmtDate(e.week.start) + ' haftası' : C.relDay(e.date)) + '</div></div></div>';
    }).join('');
  }

  /* ================= GÜNLÜK SAYFA HEDEFİ ================= */
  function dailyFor(pid) {
    var g = C.dailyGoalOf(S.goals, pid);
    return g ? C.dailyWeek(S.books, pid, g, C.weekStart(C.today()), C.today()) : null;
  }
  /** Ana ekrandaki uyarı: yalnızca günlük hedefi olan kişinin kendi kitaplığı açıkken (ebeveyn kartı yok) */
  function renderDailyBanner() {
    var el = $('daily-banner'), pid = S.view;
    var w = isPerson(pid) ? dailyFor(pid) : null;
    if (!w || !w.today) { el.hidden = true; return; }
    var t = w.today, done = t.left === 0, pct = Math.min(100, Math.round(t.pages * 100 / w.goal));
    el.className = done ? 'done' : '';
    el.innerHTML = '<div class="row"><b style="font-size:16px">Bugün ' + t.pages + ' / ' + w.goal + ' sayfa</b><span style="font-size:13px;font-weight:600">' + (done ? 'Tamam' : t.left + ' kaldı') + '</span></div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div><div class="msg">' + esc(C.dailyMessage(w)) + '</div>' +
      '<div class="acts"><button class="p" data-act="daily-log">Okuma kaydı ekle</button><button class="s" data-act="daily-karne">Karne</button></div>';
    el.hidden = false;
  }
  function dailyLog() {
    var pid = reader();
    var reading = S.books.filter(function (b) { return b.reads[pid] && b.reads[pid].status === 'reading'; }).sort(function (a, b) {
      var la = a.reads[pid].log, lb = b.reads[pid].log;
      return (lb.length ? lb[lb.length - 1].date : '') < (la.length ? la[la.length - 1].date : '') ? -1 : 1;
    });
    if (!reading.length) { toast('Önce okuduğun kitabı açıp "Okuyor" olarak işaretle'); return; }
    openEdit(reading[0], false, 'list');
    setTimeout(function () { var el = $('new-page'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } }, 50);
    if (reading.length > 1) toast('Başka kitap okuduysan listeden onu aç: ' + reading.slice(1).map(function (b) { return b.title; }).join(', '), 4000);
  }
  var LEG = [['ok', 'hedef tamam'], ['tel', 'sonradan telafi'], ['wait', 'telafi bekliyor'], ['miss', 'eksik kaldı'], ['today', 'bugün']];
  function dailySection(pid) {
    var w = dailyFor(pid);
    if (!w) return '<div class="goal-card"><div style="display:flex;justify-content:space-between;align-items:center"><b>Günlük sayfa hedefi</b><button class="link" data-act="daily-set">Hedef koy</button></div></div>';
    var t = w.today || { pages: 0, left: w.goal }, frac = Math.min(1, t.pages / w.goal), C2 = 2 * Math.PI * 42;
    var h = '<div class="goal-card"><div class="daily-today"><svg role="img" aria-label="Bugün ' + t.pages + ' / ' + w.goal + ' sayfa" width="92" height="92" viewBox="0 0 100 100" style="width:92px;height:92px">' +
      '<circle cx="50" cy="50" r="42" fill="none" stroke="#E1E9F4" stroke-width="12"/><circle cx="50" cy="50" r="42" fill="none" stroke="' + (t.left ? '#1D4E89' : '#1F5F4F') + '" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + (C2 * frac).toFixed(1) + ' ' + C2.toFixed(1) + '" transform="rotate(-90 50 50)"/>' +
      '<text x="50" y="47" text-anchor="middle" font-size="24" font-weight="700" fill="#1B1B19" stroke="none">' + t.pages + '</text><text x="50" y="66" text-anchor="middle" font-size="12" fill="#5C5B55" stroke="none">/ ' + w.goal + '</text></svg>' +
      '<div style="display:flex;flex-direction:column;gap:4px"><b style="font-size:17px">' + (t.left ? 'Bugün ' + t.left + ' sayfa daha' : 'Bugünkü hedef tamam!') + '</b><div class="small" style="color:#3D3D38">' + esc(C.dailyMessage(w).replace(/^Bugünkü hedef tamam(, aferin)?! ?/, '')) + '</div></div></div></div>';
    var max = Math.max(w.goal * 1.4, Math.max.apply(null, w.days.map(function (d) { return d.pages; })) || 1), H = 96;
    var gl = Math.round(w.goal / max * H) + 17;
    h += '<div class="goal-card"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Bu haftanın karnesi</b><span class="muted small">' + C.fmtDate(w.start).slice(0, 5) + ' – ' + C.fmtDate(C.addDays(w.start, 6)).slice(0, 5) + '</span></div>';
    h += '<div style="display:flex;align-items:center;gap:14px"><div class="karne-score"><b>' + (w.score == null ? '–' : w.score) + '</b><span>/ 100</span></div><div class="small" style="line-height:1.5">' +
      (w.counted ? '<b>' + (w.score >= 85 ? 'Harika gidiyorsun!' : w.score >= 60 ? 'İyi gidiyorsun!' : 'Her gün biraz daha!') + '</b><br>' + w.counted + ' günün ' + w.met + '’inde hedef tamam<br><span class="muted">Ortalama ' + w.avg + ' sayfa · en uzun seri ' + w.longest + ' gün</span>'
        : '<b>Haftanın ilk günü!</b><br><span class="muted">Skor gün bitince hesaplanır.</span>') + '</div></div>';
    h += '<div class="dbars"><div class="gl" style="bottom:' + gl + 'px"></div><span class="gll" style="bottom:' + (gl + 3) + 'px">' + w.goal + '</span>' + w.days.map(function (d) {
      var hh = d.status === 'future' ? 4 : Math.max(4, Math.round(d.pages / max * H));
      return '<div class="d"><b>' + (d.status === 'future' ? '' : d.pages) + '</b><i class="st-' + d.status + '" style="height:' + hh + 'px"></i>' + d.label + '</div>';
    }).join('') + '</div>';
    h += '<div class="legend">' + LEG.map(function (l) { return '<span><i class="st-' + l[0] + '"></i>' + l[1] + '</span>'; }).join('') + '</div></div>';
    var sc = C.weekScores(S.books, pid, w.goal, C.today(), 4);
    h += '<div class="goal-card" style="gap:6px"><div style="display:flex;justify-content:space-between"><span class="muted small">Son 4 hafta skoru</span><b>' + sc.map(function (x) { return x == null ? '–' : x; }).join(' · ') + '</b></div>' +
      '<div class="muted small">Skor: %60 hedef tutturulan gün · %25 ortalama/hedef · %15 en uzun seri. Eksikler pazara kadar telafi edilebilir; bugün, gün bitince hesaba katılır.</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center"><span class="small">Günlük hedef: <b>' + w.goal + ' sayfa</b></span><button class="link" data-act="daily-set">Değiştir</button></div></div>';
    return h;
  }
  function dailySet() {
    var pid = wishPerson(), cur = C.dailyGoalOf(S.goals, pid);
    var v = prompt(C.possessive(name(pid)) + ' günlük sayfa hedefi (0 = hedef yok):', cur || 20);
    if (v == null) return;
    var n = parseInt(v, 10); if (!(n >= 0) || n > 2000) { toast('Geçerli bir sayı yazın'); return; }
    Store.setGoal(pid, 'daily', n).then(renderGoal);
  }

  /* ================= HEDEF VE İSTATİSTİK ================= */
  var MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  function renderGoal() {
    var pid = wishPerson(), y = S.goalYear, st = C.yearStats(S.books, pid, y);
    var goal = S.goals[pid] && S.goals[pid][String(y)], g = C.goalProgress(st, goal, new Date());
    $('goal-title').textContent = C.possessive(name(pid)) + ' ' + y + ' yılı';
    var max = Math.max.apply(null, st.monthly) || 1;
    var h = dailySection(pid) + '<div class="yearnav"><button data-year="-1" aria-label="Önceki yıl">‹</button><b>' + y + '</b><button data-year="1" aria-label="Sonraki yıl">›</button></div>';
    h += '<div class="goal-card"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>' + y + ' hedefi</b><button class="link" data-act="goal-set">' + (goal ? 'Değiştir' : 'Hedef koy') + '</button></div>';
    if (g) {
      var cur = y === new Date().getFullYear();
      h += '<div><span class="big">' + g.done + '</span> / ' + g.goal + ' kitap</div><div class="gbar"><i style="width:' + g.percent + '%"></i></div>' +
        '<div class="muted small">%' + g.percent + (g.reached ? ' · hedefe ulaşıldı' : (cur ? ' · hedefe ' + g.left + ' kitap kaldı (ayda ~' + g.perMonth + ')' : ' · ' + g.left + ' kitap eksik kaldı')) + '</div>';
    } else h += '<div><span class="big">' + st.finished + '</span> kitap bitirildi</div><div class="muted small">Bir yıllık hedef koyarsanız ilerleme burada görünür.</div>';
    h += '</div><div class="goal-card"><b>Ay ay bitirilen kitaplar</b><div class="months">' + st.monthly.map(function (v, i) {
      return '<div>' + (v ? '<b style="color:var(--ink)">' + v + '</b>' : '') + '<i class="' + (v ? '' : 'z') + '" style="height:' + (v ? Math.max(8, Math.round(v / max * 70)) : 4) + 'px"></i>' + MONTHS[i] + '</div>';
    }).join('') + '</div></div>';
    h += '<div class="tiles"><div><b>' + st.pages.toLocaleString('tr-TR') + '</b><span>sayfa</span></div><div><b>' + (st.perReadDay != null ? st.perReadDay : '–') + '</b><span>sayfa / okunan gün</span></div>' +
      '<div><b>' + (st.avgRating != null ? '★ ' + String(st.avgRating).replace('.', ',') : '–') + '</b><span>ort. puan</span></div></div>';
    var facts = [];
    if (st.topAuthor) facts.push('En çok okunan yazar: ' + esc(st.topAuthor.name) + ' (' + st.topAuthor.count + ')');
    if (st.longest) facts.push('En uzun kitap: ' + esc(st.longest.title) + ' (' + st.longest.pages + ' s.)');
    if (st.readDays) facts.push(st.readDays + ' gün okuma kaydı');
    if (facts.length) h += '<p class="muted small">' + facts.join(' · ') + '</p>';
    $('goal').innerHTML = h;
  }
  function goalSet() {
    var pid = wishPerson(), y = S.goalYear, cur = S.goals[pid] && S.goals[pid][String(y)];
    var v = prompt(C.possessive(name(pid)) + ' ' + y + ' hedefi (kitap sayısı, 0 = hedef yok):', cur || 12);
    if (v == null) return;
    var n = parseInt(v, 10); if (!(n >= 0) || n > 1000) { toast('Geçerli bir sayı yazın'); return; }
    Store.setGoal(pid, y, n).then(renderGoal);
  }

  /* ================= AYARLAR: EŞİTLEME, AİLE, YEDEK ================= */
  function renderSettings() {
    var h = '';
    if (!Store.syncAvailable()) {
      h = '<div class="note-box">Eşitleme henüz kurulmadı. Kurulduğunda evdeki tüm telefonlar aynı listeyi görür ve kitapçıda çapraz kontrol tüm evde yapılır. Kurulum: KURULUM.md › 3. bölüm.</div>';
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
    var mj = S.match || matchLoad(), mcand = matchCandidates().length;
    $('match-info').textContent = !Lookup.araciVar() ? 'Kitapçı aracısı kurulu değil' : mj ? 'Yarım kalan eşleştirme var (' + mj.label + ') · devam et' :
      mcand ? mcand + ' kitabın ISBN’i yok · D&R ve Kitapyurdu’nda ad ve yazarla aranır' : 'ISBN’i eksik kitap yok';
    var mc = C.missingInfo(S.books).length;
    $('missing-count').textContent = mc ? mc + ' kitabın adı veya yazarı eksik · dosyayı Claude’a gönderin, dolu dosyayı içe aktarın' : 'Adı veya yazarı eksik kitap yok';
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
    var data = JSON.stringify(C.exportData(S.books, S.people, S.wishes, S.goals), null, 1), fname = 'kitaplarim-' + C.today() + '.json', file = null;
    try { file = new File([data], fname, { type: 'application/json' }); } catch (e) {}
    var done = function () { DB.setMeta('lastBackup', C.today()).then(renderSettings); };
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Kitaplığım yedeği' }).then(done).catch(function (e) { if (e && e.name !== 'AbortError') download(data, fname, done); });
    } else download(data, fname, done);
  }
  function exportMissing() {
    var list = C.missingInfo(S.books);
    if (!list.length) { toast('Adı veya yazarı eksik kitap yok'); return; }
    var payload = { app: 'kitapligim', version: 3, purpose: 'eksik-bilgi', note: 'Claude: her kitap için title/author/totalPages alanlarını doldurup aynı biçimde geri gönder. id ve isbn değişmesin.',
      exportedAt: new Date().toISOString(), people: S.people,
      books: list.map(function (b) { return { id: b.id, isbn: b.isbn, title: b.title, author: b.author, owner: b.owner, shelf: b.shelf, totalPages: b.totalPages }; }) };
    var data = JSON.stringify(payload, null, 1), fname = 'eksik-kitaplar-' + C.today() + '.json', file = null;
    try { file = new File([data], fname, { type: 'application/json' }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: 'Bilgisi eksik kitaplar' }).catch(function (e) { if (e && e.name !== 'AbortError') download(data, fname, function () {}); });
    else download(data, fname, function () {});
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
    var parsedAll = C.parseImport(P.text, { people: S.people, defaultOwner: P.owner, reader: reader() });
    var wKey = function (w) { return w.person + '|' + (w.isbn || C.norm(w.title)); }, haveW = {};
    S.wishes.forEach(function (w) { haveW[wKey(w)] = 1; });
    var newWishes = (parsedAll.wishes || []).filter(function (w) { return !haveW[wKey(w)]; });
    pp.then(function () { return Store.writeMany(res.books, res.changed, S.importMode === 'replace'); }).then(function () {
      newWishes.forEach(function (w) { Store.putWish(w); });
      var g = parsedAll.goals || {};
      Object.keys(g).forEach(function (pid) { Object.keys(g[pid] || {}).forEach(function (y) { if (!(S.goals[pid] && S.goals[pid][y])) Store.setGoal(pid, y, g[pid][y]); }); });
      var noIsbn = P.plan.filter(function (p) { return p.kind === 'new-noisbn'; }).map(function (p) { return p.book.id; })
        .filter(function (id) { var b = findBook(id); return b && !b.isbn && b.title; });
      var shelfLbl = (P.books.filter(function (b) { return b.shelf; })[0] || {}).shelf || P.name;
      S.pending = null;
      toast(res.added + ' kitap eklendi' + (res.merged ? ', ' + res.merged + ' kitap birleştirildi' : ''), 3500);
      S.filter = 'all'; renderList();
      if (noIsbn.length && Lookup.araciVar() && S.importMode !== 'replace') matchStart(noIsbn, shelfLbl); else show('v-list');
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
      Lookup.lookupAll(b.isbn).then(function (res) {
        var info = res.info; if (!info) return;
        var ch = false;
        ['title', 'author', 'totalPages', 'cover', 'publisher'].forEach(function (k) { if (!b[k] && info[k]) { b[k] = info[k]; ch = true; } });
        b.needsInfo = !b.title;
        if (ch) { fixed++; return save(b); }
      }).then(next, next);
    })();
  }

  /* ================= RAF EŞLEŞTİRME (v0.3.2) ================= */
  var LS_MATCH = 'kitapligim.match.v1', LS_MATCH_NO = 'kitapligim.matchNo.v1', MATCH_PAGE = 10, MATCH_PAR = 3;
  function matchLoad() { try { return JSON.parse(lsGet(LS_MATCH) || 'null'); } catch (e) { return null; } }
  function matchStore() { if (S.match) lsSet(LS_MATCH, JSON.stringify(S.match)); else try { localStorage.removeItem(LS_MATCH); } catch (e) {} }
  function matchNoSet() { try { return JSON.parse(lsGet(LS_MATCH_NO) || '{}'); } catch (e) { return {}; } }
  function matchCandidates() {
    var no = matchNoSet();
    return S.books.filter(function (b) { return !b.isbn && b.title && !no[b.id]; });
  }
  function matchStart(ids, label) {
    if (!Lookup.araciVar()) { toast('Kitapçı aracısı kurulu değil'); return; }
    S.match = { ids: ids, label: label || '', res: {}, startedAt: new Date().toISOString() };
    matchStore(); S.matchView = 'summary'; renderMatch(); show('v-match'); matchRun();
  }
  function matchOpen() {
    if (!S.match) S.match = matchLoad();
    if (!S.match) {
      var c = matchCandidates();
      if (!c.length) { toast('ISBN’i eksik kitap yok'); return; }
      var shelves = {}; c.forEach(function (b) { if (b.shelf) shelves[b.shelf] = 1; });
      var ks = Object.keys(shelves);
      return matchStart(c.map(function (b) { return b.id; }), ks.length === 1 ? ks[0] : c.length + ' kitap');
    }
    S.matchView = 'summary'; renderMatch(); show('v-match'); matchRun();
  }
  function matchCounts() {
    var M = S.match, n = { total: M.ids.length, done: 0, ok: 0, check: 0, none: 0, err: 0, saved: 0, okLeft: 0, checkLeft: 0 };
    M.ids.forEach(function (id) {
      var r = M.res[id]; if (!r) return;
      n.done++; n[r.cls] = (n[r.cls] || 0) + 1;
      if (r.dec === 'yes') n.saved++;
      if (r.cls === 'ok' && !r.dec) n.okLeft++;
      if (r.cls === 'check' && !r.dec) n.checkLeft++;
    });
    return n;
  }
  function matchRun() {
    var M = S.match; if (!M || S.matchRunning) return;
    S.matchRunning = true;
    var queue = M.ids.filter(function (id) { return !M.res[id] || M.res[id].cls === 'err'; });
    queue.forEach(function (id) { if (M.res[id] && M.res[id].cls === 'err') delete M.res[id]; });
    var active = 0, lastRender = 0;
    function paint(force) {
      var now = Date.now();
      if (current() === 'v-match' && (force || now - lastRender > 400)) { lastRender = now; renderMatch(); }
    }
    function next() {
      if (S.match !== M) { S.matchRunning = false; return; }
      if (!queue.length) { if (!active) { S.matchRunning = false; S.matchNow = ''; matchStore(); paint(true); } return; }
      var id = queue.shift(), b = findBook(id);
      if (!b || b.isbn || !b.title) { M.res[id] = { cls: 'skip' }; return next(); }
      active++; S.matchNow = b.title; paint();
      Lookup.storeSearch(b.title, b.author).then(function (res) {
        if (res.status === 'error' || res.status === 'offline') { M.res[id] = { cls: 'err', why: res.detail || res.status }; return; }
        var cands = (res.results || []).slice(0, 5).map(function (c) {
          return { source: c.source, title: c.title, author: c.author, publisher: c.publisher, isbn: c.isbn, pages: c.totalPages, cover: c.cover };
        });
        var m = C.classifyMatch({ title: b.title, author: b.author }, cands);
        M.res[id] = { cls: m.cls, best: m.best, cands: cands, pre: m.cls === 'check' && m.scores[0] && m.scores[0].title >= 0.8 && m.scores[0].author !== false };
      }).catch(function (e) { M.res[id] = { cls: 'err', why: e.message }; })
        .then(function () { active--; matchStore(); paint(); next(); });
    }
    if (!queue.length) { S.matchRunning = false; paint(true); return; }
    for (var i = 0; i < MATCH_PAR; i++) next();
  }
  function matchApply(ids) {
    var M = S.match, changed = [], taken = 0;
    var all = S.books.slice();
    ids.forEach(function (id) {
      var r = M.res[id], b = all.filter(function (x) { return x.id === id; })[0];
      if (!r || !b || r.best < 0 || !r.cands[r.best]) return;
      var out = C.applyMatch(b, r.cands[r.best], all);
      if (out.isbnTaken) taken++;
      out.book.updatedAt = new Date().toISOString();
      all = all.map(function (x) { return x.id === id ? out.book : x; });
      changed.push(out.book); r.dec = 'yes';
    });
    matchStore();
    if (!changed.length) return Promise.resolve(0);
    return Store.writeMany(all, changed, false).then(function () {
      if (taken) toast(taken + ' kitabın ISBN’i evde başka bir kitapta zaten var; ona ISBN yazılmadı, diğer bilgiler eklendi.', 5000);
      return changed.length;
    });
  }
  function matchOkAll() {
    var M = S.match, ids = M.ids.filter(function (id) { var r = M.res[id]; return r && r.cls === 'ok' && r.dec !== 'no' && r.dec !== 'yes'; });
    matchApply(ids).then(function (n) { toast(n + ' kitap kitapçı bilgisiyle güncellendi'); S.matchView = 'summary'; renderMatch(); })
      .catch(function (e) { toast('Kaydedilemedi: ' + e.message, 4000); });
  }
  function matchPageIds() {
    var M = S.match;
    return M.ids.filter(function (id) { var r = M.res[id]; return r && r.cls === 'check' && !r.dec; }).slice(0, MATCH_PAGE);
  }
  function matchToggle(id, v) {
    var r = S.match.res[id]; if (!r) return;
    if (S.matchView === 'ok') { r.dec = v === 'yes' ? null : 'no'; matchStore(); renderMatch(); return; }
    S.matchSel = S.matchSel || {};
    S.matchSel[id] = v === 'yes'; renderMatch();
  }
  function matchPickEdition(id, i) {
    var r = S.match.res[id]; if (!r) return;
    if (i < 0) { S.matchSel = S.matchSel || {}; S.matchSel[id] = false; }
    else { r.best = i; S.matchSel = S.matchSel || {}; S.matchSel[id] = true; }
    S.matchOpenRow = null; matchStore(); renderMatch();
  }
  function matchSavePage() {
    var M = S.match, ids = matchPageIds(), sel = S.matchSel || {}, yes = [], no = matchNoSet();
    ids.forEach(function (id) {
      var on = sel[id] !== undefined ? sel[id] : !!M.res[id].pre;
      if (on) yes.push(id); else { M.res[id].dec = 'no'; no[id] = 1; }
    });
    lsSet(LS_MATCH_NO, JSON.stringify(no));
    matchApply(yes).then(function (n) {
      S.matchSel = null; S.matchOpenRow = null;
      toast(n + ' kitap kaydedildi');
      if (!matchPageIds().length) S.matchView = 'summary';
      renderMatch(); window.scrollTo(0, 0);
    }).catch(function (e) { toast('Kaydedilemedi: ' + e.message, 4000); });
  }
  function matchRetry() { matchRun(); renderMatch(); }
  function matchFinish() {
    var M = S.match, no = matchNoSet();
    M.ids.forEach(function (id) { var r = M.res[id]; if (r && r.cls === 'none') no[id] = 1; });
    lsSet(LS_MATCH_NO, JSON.stringify(no));
    S.match = null; matchStore(); renderList(); show('v-list');
  }
  function mBar(n) {
    var p = function (k) { return n.total ? (n[k] || 0) / n.total * 100 : 0; };
    return '<div class="mbar" role="img" aria-label="' + n.done + ' / ' + n.total + ' kitap"><i class="g" style="width:' + p('ok') + '%"></i><i class="o" style="width:' + p('check') + '%"></i><i class="n" style="width:' + (p('none') + p('err')) + '%"></i></div>';
  }
  function mRowSpine(b) { return '<span class="bmeta"><span class="bt">' + esc(b.title) + '</span><span class="ba">' + esc(b.author || '—') + '</span></span>'; }
  function mRowCand(c) {
    return coverHtml(c) + '<span class="bmeta"><span class="bt">' + esc(c.title) + '</span><span class="ba">' + esc([c.author, c.publisher].filter(Boolean).join(' · ')) + '</span></span>';
  }
  function renderMatch() {
    var M = S.match, h = '';
    if (!M) { $('match-body').innerHTML = ''; return; }
    var n = matchCounts(), V = S.matchView || 'summary';
    $('match-back').textContent = V === 'summary' ? '‹ Kitaplığım' : '‹ Özet';
    if (V === 'summary') {
      var running = S.matchRunning && n.done < n.total;
      h += '<div class="muted small">' + esc(M.label) + '</div><h1>' + (running ? 'Raf eşleştiriliyor' : 'Raf eşleştirme') + '</h1>' +
        '<div class="card-box"><div class="prog-top"><span><b>' + n.done + '</b> / ' + n.total + ' kitap</span><span class="muted small">D&amp;R → Kitapyurdu</span></div>' + mBar(n) +
        '<div class="muted small">' + (running ? 'Şimdi aranan: <b>' + esc(S.matchNow || '') + '</b> · Uygulamayı kapatırsanız kaldığı yerden devam eder.' :
          n.err ? n.err + ' kitapta kitapçıya ulaşılamadı.' : 'Arama bitti.') + '</div>' +
        (!running && n.err ? '<button class="btn-ghost" data-act="match-retry">Ulaşılamayanları tekrar dene</button>' : '') + '</div>';
      h += '<div class="card-box"><div class="mhead"><span class="dot g">' + ICON.check + '</span><div><b>Kesin eşleşme · ' + (n.ok || 0) + '</b><span>Ad ve yazar bire bir tuttu' + (n.saved ? ' · ' + n.saved + ' kaydedildi' : '') + '</span></div></div>' +
        (n.okLeft ? '<button class="btn-primary" data-act="match-ok-all">' + n.okLeft + ' kitabı onayla</button><button class="link" data-act="match-list-ok">Önce listeyi gör</button>' : '') + '</div>';
      h += '<button class="card-box mlink" data-act="match-check"' + (n.checkLeft ? '' : ' disabled') + '><span class="dot o">!</span><span><b>Kontrol et · ' + n.checkLeft + '</b><span>Benzer ama emin değil · 10’arlı sayfalar</span></span></button>';
      h += '<button class="card-box mlink" data-act="match-none"' + ((n.none || 0) ? '' : ' disabled') + '><span class="dot n">?</span><span><b>Bulunamadı · ' + (n.none || 0) + '</b><span>Sırttan okunan adla kalır</span></span></button>';
      h += '<p class="muted small center">Sahip ve raf bilgisi korunur; kitapçıdan yalnız ISBN, tam ad, yazar, yayınevi, sayfa sayısı ve kapak alınır. Raf sırtından baskı anlaşılamadığı için kitapçının ilk sıradaki baskısı seçilir.</p>';
      if (!running) h += '<button class="btn-dark" data-act="match-finish">Eşleştirmeyi kapat</button>';
    } else if (V === 'ok') {
      var okIds = M.ids.filter(function (id) { var r = M.res[id]; return r && r.cls === 'ok' && r.dec !== 'yes'; });
      h += '<h1>Kesin eşleşmeler</h1><p class="muted small">İşareti kaldırdıklarınız kaydedilmez.</p><ul class="mini mlist">' + okIds.map(function (id) {
        var r = M.res[id], b = findBook(id), c = r.cands[r.best], on = r.dec !== 'no'; if (!b || !c) return '';
        return '<li>' + mRowCand(c) + '<button class="tick' + (on ? ' on' : '') + '" data-mt="' + id + '" data-v="' + (on ? 'no' : 'yes') + '" aria-label="' + (on ? 'İşareti kaldır' : 'İşaretle') + '">' + ICON.check + '</button></li>';
      }).join('') + '</ul><button class="btn-primary" data-act="match-ok-all">İşaretlileri kaydet</button>';
    } else if (V === 'check') {
      var ids = matchPageIds(), sel = S.matchSel || {}, page = Math.floor((n.check - n.checkLeft) / MATCH_PAGE) + 1, pages = Math.ceil(n.check / MATCH_PAGE) || 1;
      var on = 0;
      h += '<h1>Kontrol et</h1><div class="muted small">Sayfa ' + page + ' / ' + pages + ' · ' + n.checkLeft + ' kitap kaldı</div>' +
        '<div class="mcols"><span>RAFTA OKUNAN</span><span>KİTAPÇIDA BULUNAN</span></div><ul class="mini mlist">' + ids.map(function (id) {
          var r = M.res[id], b = findBook(id), c = r.cands[r.best]; if (!b || !c) return '';
          var isOn = sel[id] !== undefined ? sel[id] : !!r.pre; if (isOn) on++;
          var row = '<li class="mrow"><button class="mspine" data-mx="' + id + '">' + mRowSpine(b) + '</button><button class="mcand" data-mx="' + id + '">' + mRowCand(c) +
            (r.cands.length > 1 ? '<span class="more">+' + (r.cands.length - 1) + '</span>' : '') + '</button>' +
            '<button class="tick' + (isOn ? ' on' : '') + '" data-mt="' + id + '" data-v="' + (isOn ? 'no' : 'yes') + '" aria-label="' + (isOn ? 'Yanlış' : 'Doğru') + '">' + (isOn ? ICON.check : ICON.x) + '</button></li>';
          if (S.matchOpenRow === id) row += '<li class="medit"><div class="lbl">Diğer sonuçlar</div>' + r.cands.map(function (x, i) {
            return '<button class="cand' + (i === r.best ? ' on' : '') + '" data-me="' + id + '" data-i="' + i + '">' + mRowCand(x) + '<span class="ba">' + esc(x.source) + '</span></button>';
          }).join('') + '<button class="btn-ghost" data-me="' + id + '" data-i="-1">Hiçbiri değil</button></li>';
          return row;
        }).join('') + '</ul><p class="muted small center">Satıra dokunursanız diğer baskılar açılır. İşaretsiz kalanlar sırttaki adla kalır.</p>' +
        '<button class="btn-primary" data-act="match-save-page">İşaretli ' + on + ' kitabı kaydet' + (n.checkLeft > ids.length ? ' · sonraki sayfa' : '') + '</button>';
    } else if (V === 'none') {
      var noneIds = M.ids.filter(function (id) { return M.res[id] && M.res[id].cls === 'none'; });
      h += '<h1>Bulunamadı</h1><p class="muted small">Bu kitaplar raf sırtından okunan adla kaydedildi. İsterseniz kitabı açıp <b>Kapaktan oku</b> ile düzeltebilir ya da Ayarlar › “Bilgisi eksik kitapları Claude’a gönder” ile bana iletebilirsiniz.</p><ul class="mini mlist">' +
        noneIds.map(function (id) { var b = findBook(id); return b ? '<li><button class="mspine" data-open="' + id + '">' + mRowSpine(b) + '</button></li>' : ''; }).join('') + '</ul>';
    }
    $('match-body').innerHTML = h;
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
    'person-add': personAdd,
    'buy-wish': addDraft, 'draft-to-wish': draftToWish,
    'wish-scan': function () { startScan('wish'); },
    'wish-name': function () { $('wish-form').hidden = false; $('wf-title').focus(); },
    'wish-form-cancel': function () { $('wish-form').hidden = true; },
    'wish-form-save': wishFormSave, 'wish-save-scan': wishSaveScan,
    'goal-set': goalSet, 'export-missing': exportMissing,
    'daily-log': dailyLog, 'daily-set': dailySet,
    'daily-karne': function () { renderGoal(); show('v-goal'); },
    'confirm-edit': function () { if (S.result) { S.result.confirm = false; renderSheet(); } },
    'confirm-no': function () {
      var R = S.result; if (!R) return;
      R.confirm = false; R.info = null;
      if (R.web && R.web.results.length) { R.draft.title = R.web.q; renderSheet(); return; }
      R.web = null; R.draft.title = ''; R.draft.author = '';
      startOcr('scan');
    },
    'match-open': function () { matchOpen(); }, 'match-ok-all': matchOkAll, 'match-list-ok': function () { S.matchView = 'ok'; renderMatch(); },
    'match-check': function () { S.matchView = 'check'; S.matchSel = null; renderMatch(); },
    'match-none': function () { S.matchView = 'none'; renderMatch(); },
    'match-summary': function () { S.matchView = 'summary'; renderMatch(); },
    'match-save-page': matchSavePage, 'match-retry': matchRetry, 'match-finish': matchFinish,
    'match-back': function () { if (S.matchView && S.matchView !== 'summary') { S.matchView = 'summary'; renderMatch(); } else { renderList(); show('v-list'); } }
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act]');
    if (a && ACTIONS[a.dataset.act]) { e.preventDefault(); ACTIONS[a.dataset.act](); return; }
    var tab = e.target.closest('[data-tab]');
    if (tab) { renderTab(tab.dataset.tab); show(tab.dataset.tab); return; }
    var wb = e.target.closest('[data-wish-buy]');
    if (wb) { wishBuy(wb.dataset.wishBuy); return; }
    var wd = e.target.closest('[data-wish-del]');
    if (wd) { if (confirm('İstek listesinden çıkarılsın mı?')) Store.removeWish(wd.dataset.wishDel).then(renderWish); return; }
    var yr = e.target.closest('[data-year]');
    if (yr) { S.goalYear += +yr.dataset.year; renderGoal(); return; }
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
    var wp = e.target.closest('[data-web-pick]');
    if (wp) { pickWeb(+wp.dataset.webPick); return; }
    var mt = e.target.closest('[data-mt]');
    if (mt) { matchToggle(mt.dataset.mt, mt.dataset.v); return; }
    var mx = e.target.closest('[data-mx]');
    if (mx) { S.matchOpenRow = S.matchOpenRow === mx.dataset.mx ? null : mx.dataset.mx; renderMatch(); return; }
    var me = e.target.closest('[data-me]');
    if (me) { matchPickEdition(me.dataset.me, +me.dataset.i); return; }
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
    S.books = books; S.people = people; S.wishes = Store.wishes(); S.goals = Store.goals();
    var v = current();
    if (TABS.indexOf(v) >= 0) renderTab(v);
    else if (v === 'v-settings') renderSettings();
    else if (v === 'v-scan' && S.scanMode === 'batch') renderSheet();
    else if (v === 'v-match') renderMatch();
  });
  Store.init().then(function () {
    S.me = lsGet(LS_ME); S.view = lsGet(LS_VIEW);
    if (!isPerson(S.me)) S.me = null;
    if (!S.view || (S.view !== C.ALL && S.view !== C.SHARED && !isPerson(S.view))) S.view = S.me || C.ALL;
    S.wishes = Store.wishes(); S.goals = Store.goals();
    renderList(); show('v-list');
    if (!S.me) openWho(true);
    var mj = matchLoad();
    if (mj && mj.ids.some(function (id) { return !mj.res[id]; }) && Lookup.araciVar()) { S.match = mj; matchRun(); toast('Yarım kalan raf eşleştirmesi arka planda sürüyor · Ayarlar › Bakım', 3500); }
    DB.persist();
  }).catch(function (e) { toast('Veritabanı açılamadı: ' + e.message, 5000); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  self.__app = { S: S, C: C, onCode: onCode, startScan: startScan, pickView: pickView, houseJoin: houseJoin, onOcrFile: onOcrFile, show: show, renderTab: renderTab, version: VERSION };
})();
