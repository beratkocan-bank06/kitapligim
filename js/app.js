/* Kitaplığım – arayüz */
(function () {
  'use strict';
  var C = self.Core, VERSION = '0.1.1';
  var S = {
    books: [], filter: 'all', query: '',
    edit: null, editIsNew: false, editFrom: 'list',
    scanMode: 'single', scanBusy: false, lastCode: '', lastCodeAt: 0, result: null,
    cand: '', candAt: 0, badReads: 0,
    batchStatus: 'unread', batch: [],
    importMode: 'merge', pending: null
  };
  var $ = function (id) { return document.getElementById(id); };
  var ICON_X = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_OK = '<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
  var ICON_NO = '<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 16.5v.5"/></svg>';
  var ICON_Q = '<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 16.5v.5"/></svg>';
  var ICON_STAR = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg, ms) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, ms || 2400);
  }
  function show(id) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === id); });
    window.scrollTo(0, 0);
  }
  function coverHtml(b, lg) {
    var cls = 'cover' + (lg ? ' lg' : '');
    return b && b.cover ? '<img class="' + cls + '" src="' + esc(b.cover) + '" alt="" loading="lazy">' : '<div class="' + cls + '" aria-hidden="true"></div>';
  }
  function badge(status) { return '<span class="badge ' + status + '">' + C.STATUS_LABEL[status] + '</span>'; }
  function displayTitle(b) { return b.title || (b.isbn ? 'ISBN ' + C.formatIsbn(b.isbn) : '(adsız)'); }
  function seg(current, attr) {
    return '<div class="seg">' + C.STATUS.map(function (s) {
      return '<button type="button" ' + attr + ' data-status="' + s + '" class="' + (s === current ? 'on' : '') + '">' + C.STATUS_LABEL[s] + '</button>';
    }).join('') + '</div>';
  }
  function upsertLocal(b) {
    var i = S.books.findIndex(function (x) { return x.id === b.id; });
    if (i >= 0) S.books[i] = b; else S.books.push(b);
  }
  function save(b) { return DB.put(b).then(function () { upsertLocal(b); return b; }); }

  /* ================= LİSTE ================= */
  function renderList() {
    var c = C.counts(S.books);
    $('stats').innerHTML = [
      ['all', '', c.total, 'Toplam'], ['read', 'g', c.read, 'Okundu'],
      ['reading', 'b', c.reading, 'Okuyorum'], ['unread', 'o', c.unread, 'Okunmadı']
    ].map(function (x) {
      return '<button class="stat ' + x[1] + '" data-filter="' + x[0] + '"><b>' + x[2] + '</b><span>' + x[3] + '</span></button>';
    }).join('');
    document.querySelectorAll('#pills button').forEach(function (b) { b.classList.toggle('on', b.dataset.filter === S.filter); });
    var list = C.filterBooks(S.books, S.query, S.filter);
    $('books').innerHTML = list.map(function (b) {
      var p = b.status === 'reading' ? C.progress(b) : null;
      return '<li><button class="book" data-open="' + esc(b.id) + '">' + coverHtml(b) +
        '<div class="bmeta"><div class="bt">' + esc(displayTitle(b)) + '</div><div class="ba">' + esc(b.author || (b.needsInfo ? 'Bilgi eksik' : '')) +
        (b.shelf ? ' · ' + esc(b.shelf) : '') + '</div>' +
        (p && p.percent != null ? '<div class="bar"><i style="width:' + p.percent + '%"></i></div>' : '') +
        '</div>' + badge(b.status) + '</button></li>';
    }).join('');
    $('empty').hidden = S.books.length > 0;
    if (S.books.length && !list.length) $('books').innerHTML = '<li class="muted center small" style="padding:30px">Sonuç yok.</li>';
  }

  /* ================= DÜZENLEME / DETAY ================= */
  function openEdit(book, isNew, from) {
    S.edit = JSON.parse(JSON.stringify(book));
    S.editIsNew = !!isNew; S.editFrom = from || 'list';
    renderEdit(); show('v-edit');
  }
  function collectForm() {
    if (!S.edit) return;
    document.querySelectorAll('#edit-form [data-f]').forEach(function (el) { S.edit[el.dataset.f] = el.value; });
  }
  function renderEdit() {
    var b = S.edit, p = C.progress(b);
    var h = '<div class="edit-head"><label class="cover-btn">' + coverHtml(b, true) +
      '<small>Kapak çek</small><input type="file" accept="image/*" capture="environment" id="cover-input" hidden></label>' +
      '<div class="fields">' +
      '<label class="field">Kitap adı<input data-f="title" value="' + esc(b.title) + '" required>' + (b.title ? '' : LIVE_TEXT_HINT) + '</label>' +
      '<label class="field">Yazar<input data-f="author" value="' + esc(b.author) + '"></label>' +
      '</div></div>' +
      '<div class="two-col"><label class="field">ISBN<input data-f="isbn" inputmode="numeric" value="' + esc(b.isbn || '') + '" placeholder="isteğe bağlı"></label>' +
      '<label class="field">Sayfa sayısı<input data-f="totalPages" inputmode="numeric" value="' + (b.totalPages || '') + '"></label></div>' +
      '<div class="lbl">Okuma durumu</div>' + seg(b.status, 'data-edit-status');

    if (b.status === 'reading' || b.log.length) {
      h += '<div class="card"><div class="prog-top"><div style="font-weight:600">Kaldığım sayfa</div><div class="muted"><b>' + p.current + '</b>' +
        (p.total ? ' / ' + p.total : '') + '</div></div>' +
        (p.percent != null ? '<div class="pbar"><i style="width:' + p.percent + '%"></i></div>' : '') +
        '<div class="muted small">' + (p.percent != null ? '%' + p.percent : 'Sayfa sayısını girerseniz yüzde görünür') +
        (p.avgPerDay != null ? ' · okunan günlerde ortalama ' + p.avgPerDay + ' sayfa' : '') + '</div></div>';
      if (b.status === 'reading') {
        h += '<div class="card"><div style="font-weight:600">Yeni okuma kaydı</div><div class="two-col">' +
          '<label class="field">Tarih<input type="date" id="new-date" value="' + C.today() + '"></label>' +
          '<label class="field">Kaldığım sayfa<input id="new-page" inputmode="numeric" placeholder="' + (p.current ? p.current + '’den sonra' : 'örn. 25') + '"></label></div>' +
          '<div class="small" style="color:var(--blue)" id="new-calc">Bu kayıtta okunan sayfa otomatik hesaplanır.</div>' +
          '<button type="button" class="btn-blue" data-act="add-log">Kaydı ekle</button></div>';
      }
      if (b.log.length) {
        h += '<div class="lbl">Okuma günlüğü</div><ul class="log">' + b.log.slice().reverse().map(function (e, ri) {
          var i = b.log.length - 1 - ri;
          return '<li><span class="d">' + C.fmtDate(e.date) + '</span><span class="p">s. ' + e.page + '</span><span class="n">+' + e.pages + ' sayfa</span>' +
            '<button type="button" class="x" data-del-log="' + i + '" aria-label="Kaydı sil">' + ICON_X + '</button></li>';
        }).join('') + '</ul>';
      }
    }
    h += '<div class="group">' +
      '<label class="grow-row">Okuma tarihi<input type="date" data-f="readDate" value="' + esc(b.readDate) + '"></label>' +
      '<div class="grow-row">Puan<div class="stars" role="group" aria-label="Puan">' + [1, 2, 3, 4, 5].map(function (n) {
        return '<button type="button" data-star="' + n + '" class="' + (n <= b.rating ? 'on' : '') + '" aria-label="' + n + ' yıldız">' + ICON_STAR + '</button>';
      }).join('') + '</div></div>' +
      '<label class="grow-row">Raf yeri<input data-f="shelf" value="' + esc(b.shelf) + '" placeholder="örn. Salon 3. raf"></label></div>' +
      '<label class="field">Not<textarea data-f="note">' + esc(b.note) + '</textarea></label>' +
      '<button type="button" class="btn-primary" data-act="save-book">Kaydet</button>' +
      (S.editIsNew ? '' : '<button type="button" class="danger" data-act="delete-book">Kitabı kütüphaneden sil</button>');
    $('edit-form').innerHTML = h;
  }
  function onEditClick(e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.dataset.editStatus !== undefined && t.dataset.status) {
      collectForm(); C.setStatus(S.edit, t.dataset.status); renderEdit(); return;
    }
    if (t.dataset.star) { collectForm(); var n = +t.dataset.star; S.edit.rating = S.edit.rating === n ? 0 : n; renderEdit(); return; }
    if (t.dataset.delLog !== undefined) {
      collectForm(); C.removeLogEntry(S.edit, +t.dataset.delLog); renderEdit(); return;
    }
  }
  function addLog() {
    collectForm();
    var d = $('new-date').value || C.today(), pg = parseInt($('new-page').value, 10);
    if (!(pg >= 0)) { toast('Kaldığınız sayfayı yazın'); return; }
    var tp = parseInt(S.edit.totalPages, 10) || 0;
    if (tp && pg > tp) { toast('Sayfa, kitabın sayfa sayısından büyük olamaz'); return; }
    C.addLogEntry(S.edit, d, pg);
    if (tp && pg >= tp && confirm('Kitabı bitirdiniz. "Okundu" olarak işaretlensin mi?')) {
      C.setStatus(S.edit, 'read'); S.edit.readDate = d;
    }
    renderEdit();
  }
  function saveEdit() {
    collectForm();
    var b = S.edit;
    if (b.isbn && !C.toIsbn13(b.isbn)) { toast('ISBN geçersiz görünüyor; kontrol edin veya boş bırakın'); return; }
    if (!String(b.title).trim()) { toast('Kitap adı gerekli'); return; }
    b = C.sanitize(b); b.needsInfo = false;
    if (b.isbn) {
      var dup = S.books.filter(function (x) { return x.isbn === b.isbn && x.id !== b.id; })[0];
      if (dup && !confirm('Bu ISBN ile kayıtlı başka bir kitap var: "' + dup.title + '". Yine de kaydedilsin mi?')) return;
    }
    save(b).then(function () {
      toast(S.editIsNew ? 'Kütüphaneye eklendi' : 'Kaydedildi');
      var from = S.editFrom; S.edit = null;
      if (from === 'scan') { startScan('single'); } else { renderList(); show('v-list'); }
    }).catch(function (e) { toast('Kaydedilemedi: ' + e.message); });
  }
  function deleteEdit() {
    var b = S.edit;
    if (!confirm('"' + displayTitle(b) + '" kütüphaneden silinsin mi? Bu geri alınamaz.')) return;
    DB.remove(b.id).then(function () {
      S.books = S.books.filter(function (x) { return x.id !== b.id; });
      S.edit = null; toast('Silindi'); renderList(); show('v-list');
    });
  }
  function readCover(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = 360, sc = Math.min(1, max / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          res(cv.toDataURL('image/jpeg', 0.75));
        };
        img.onerror = rej; img.src = fr.result;
      };
      fr.onerror = rej; fr.readAsDataURL(file);
    });
  }

  /* ================= TARAMA ================= */
  function startScan(mode) {
    S.scanMode = mode; S.scanBusy = false; S.result = null; S.lastCode = ''; S.cand = ''; S.badReads = 0;
    if (mode === 'batch') S.batch = [];
    $('cam-title').textContent = mode === 'batch' ? 'Toplu tarama' : 'Barkod okut';
    $('cam-hint').textContent = mode === 'batch' ? 'Okunan her barkod bip sesiyle listeye eklenir' : 'Kitabın arkasındaki barkodu çerçeveye getirin';
    $('frame').classList.remove('warn');
    show('v-scan');
    renderSheet();
    Scanner.start($('video'), onCode).catch(function (e) {
      $('cam-hint').textContent = e.message;
      $('frame').classList.add('warn');
    });
  }
  function closeScan() { Scanner.stop(); renderList(); show('v-list'); }

  /** raw: okunan metin. trusted: elle yazılan ISBN (doğrulama okuması gerekmez). */
  function onCode(raw, trusted) {
    var now = Date.now();
    var isbn = C.toIsbn13(raw);
    if (!isbn) {
      // tek tük yanlış okumalar sessizce yok sayılır; üst üste gelirse yol gösterilir
      if (++S.badReads >= 4) {
        $('cam-hint').textContent = 'Barkod net okunamıyor. Telefonu barkoda paralel tutup biraz uzaklaştırın.';
        $('frame').classList.add('warn');
      }
      if (trusted) toast('Geçerli bir ISBN değil');
      return;
    }
    S.badReads = 0;
    if (!trusted) {
      // aynı ISBN art arda iki kez okunmadan kabul edilmez (yanlış okumaya karşı)
      if (S.cand !== isbn || now - S.candAt > 2000) { S.cand = isbn; S.candAt = now; return; }
      S.candAt = now;
    }
    if (isbn === S.lastCode && now - S.lastCodeAt < 2500) return;
    S.lastCode = isbn; S.lastCodeAt = now;
    $('frame').classList.remove('warn');
    $('cam-hint').textContent = S.scanMode === 'batch' ? 'Okunan her barkod bip sesiyle listeye eklenir' : 'Kitabın arkasındaki barkodu çerçeveye getirin';
    if (S.scanMode === 'batch') return onBatchCode(isbn);
    if (S.scanBusy) return;
    S.scanBusy = true; Scanner.beep();
    handleSingle(isbn);
  }

  function handleSingle(isbn) {
    var local = C.lookupLocal(S.books, isbn, null);
    if (local.kind === 'exact') { S.result = { isbn: isbn, kind: 'exact', book: local.book }; renderSheet(); return; }
    S.result = { isbn: isbn, kind: 'loading' }; renderSheet();
    Lookup.lookupIsbn(isbn).then(function (res) {
      if (!S.result || S.result.isbn !== isbn) return;
      var info = res.info;
      var r = C.lookupLocal(S.books, isbn, info);
      S.result = { isbn: isbn, kind: r.kind, book: r.book, info: info || null, lookup: res, draft: { title: info ? info.title : '', author: info ? info.author : '', status: 'unread' } };
      renderSheet();
    });
  }

  function renderSheet() {
    var sh = $('sheet');
    if (S.scanMode === 'batch') return renderBatchSheet();
    var r = S.result;
    if (!r) { sh.innerHTML = '<div class="banner wait"><div><b>Barkod bekleniyor…</b><span>Kitapçıda veya evde, kitabın arkasındaki barkodu okutun.</span></div></div>'; return; }
    if (r.kind === 'loading') { sh.innerHTML = '<div class="banner wait"><div><b>Kütüphanende yok, bilgiler aranıyor…</b><span>ISBN ' + C.formatIsbn(r.isbn) + '</span></div></div>'; return; }
    var h = '';
    if (r.kind === 'exact') {
      var b = r.book;
      h += '<div class="banner ok">' + ICON_OK + '<div><b>Bu kitap kütüphanende var</b><span>' + C.STATUS_LABEL[b.status] + ' olarak işaretli' +
        (b.status === 'reading' && b.currentPage ? ' · s. ' + b.currentPage : '') + '</span></div></div>' +
        bookInfo(b, b.isbn) + '<div class="lbl">Okuma durumu</div>' + seg(b.status, 'data-quick-status') +
        '<div class="actions"><button class="btn-ghost" data-act="result-detail">Detay</button><button class="btn-dark" data-act="next-code">Sonraki barkod</button></div>';
    } else if (r.kind === 'similar') {
      var s = r.book;
      h += '<div class="banner maybe">' + ICON_Q + '<div><b>Muhtemelen kütüphanende var</b><span>Aynı ad ve yazar, farklı baskı (barkod farklı)</span></div></div>' +
        bookInfo(s, s.isbn) + '<div class="muted small">Okutulan: ' + esc(r.info.title) + (r.info.author ? ' · ' + esc(r.info.author) : '') + ' · ISBN ' + C.formatIsbn(r.isbn) + '</div>' +
        '<div class="muted small">Kütüphanedeki durum: <b>' + C.STATUS_LABEL[s.status] + '</b></div>' +
        '<div class="actions"><button class="btn-ghost" data-act="add-anyway">Yeni kitap ekle</button><button class="btn-dark" data-act="next-code">Sonraki barkod</button></div>';
    } else {
      var d = r.draft, info = r.info;
      h += '<div class="banner no">' + ICON_NO + '<div><b>Bu kitap kütüphanende yok</b><span>' +
        lookupMsg(r) +
        '</span></div></div>' +
        '<div class="binfo">' + coverHtml(info, false) + '<div class="fields">' +
        '<label class="field">Kitap adı<input id="d-title" value="' + esc(d.title) + '">' + (d.title ? '' : LIVE_TEXT_HINT) + '</label>' +
        '<label class="field">Yazar<input id="d-author" value="' + esc(d.author) + '"></label></div></div>' +
        '<div class="muted small">ISBN ' + C.formatIsbn(r.isbn) + (info && info.totalPages ? ' · ' + info.totalPages + ' sayfa' : '') + '</div>' +
        '<div class="lbl">Okuma durumu</div>' + seg(d.status, 'data-draft-status') +
        '<div class="actions"><button class="btn-ghost" data-act="next-code">Ekleme</button><button class="btn-primary grow" data-act="add-draft">Kütüphaneye ekle</button></div>';
    }
    sh.innerHTML = h;
  }
  function lookupMsg(r) {
    var L = r.lookup || {};
    if (r.info) return 'Bilgiler ' + esc(r.info.source || 'internetten') + ' kaynağından geldi, düzeltebilirsin';
    if (L.status === 'notfound') return 'Google Books ve Open Library\'de bu kitabın kaydı yok. Adı ve yazarı yazın.';
    if (L.status === 'error') return 'Bilgi kaynaklarına ulaşılamadı (' + esc(L.detail || 'bağlantı') + '). Adı ve yazarı yazın; sonra Yedekle › Eksik bilgileri tamamla ile tekrar denenebilir.';
    return 'İnternet yok. Adı ve yazarı yazın veya sonra tamamlayın.';
  }
  var LIVE_TEXT_HINT = '<span class="hint">İpucu: kutuya dokunun, menüden <b>Metni Tara</b>yı seçip kamerayı kapaktaki ada tutun.</span>';
  function bookInfo(b, isbn) {
    return '<div class="binfo">' + coverHtml(b, true) + '<div><div class="t">' + esc(displayTitle(b)) + '</div><div class="a">' + esc(b.author) + '</div>' +
      (isbn ? '<div class="i">ISBN ' + C.formatIsbn(isbn) + '</div>' : '') + (b.shelf ? '<div class="i">Raf: ' + esc(b.shelf) + '</div>' : '') + '</div></div>';
  }
  function draftFromInputs() {
    var r = S.result; if (!r || !r.draft) return;
    if ($('d-title')) r.draft.title = $('d-title').value;
    if ($('d-author')) r.draft.author = $('d-author').value;
  }
  function nextCode() { S.result = null; S.scanBusy = false; S.lastCode = ''; renderSheet(); }
  function addDraft() {
    draftFromInputs();
    var r = S.result, d = r.draft;
    var b = C.newBook({ isbn: r.isbn, title: d.title, author: d.author, totalPages: r.info ? r.info.totalPages : 0, cover: r.info ? r.info.cover : '' });
    C.setStatus(b, d.status);
    if (!b.title) b.needsInfo = true;
    save(b).then(function () { toast('Kütüphaneye eklendi: ' + displayTitle(b)); nextCode(); });
  }
  function addAnyway() {
    var r = S.result;
    S.result = Object.assign({}, r, { kind: 'none', draft: { title: r.info.title, author: r.info.author, status: 'unread' } });
    renderSheet();
  }

  /* ---------- toplu ---------- */
  function onBatchCode(isbn) {
    if (S.batch.some(function (x) { return x.isbn === isbn; })) return;
    Scanner.beep();
    var ex = S.books.filter(function (b) { return b.isbn === isbn; })[0];
    if (ex) { S.batch.unshift({ isbn: isbn, id: ex.id, existed: true }); renderSheet(); toast('Zaten kütüphanede: ' + displayTitle(ex)); return; }
    var b = C.newBook({ isbn: isbn, needsInfo: true });
    C.setStatus(b, S.batchStatus);
    S.batch.unshift({ isbn: isbn, id: b.id, existed: false });
    save(b).then(function () {
      renderSheet();
      return Lookup.lookupIsbn(isbn);
    }).then(function (res) {
      var info = res && res.info;
      if (!info) return;
      var cur = S.books.filter(function (x) { return x.id === b.id; })[0];
      if (!cur) return; // geri alınmış
      cur.title = cur.title || info.title; cur.author = cur.author || info.author;
      cur.totalPages = cur.totalPages || info.totalPages || 0; cur.cover = cur.cover || info.cover || '';
      cur.needsInfo = !cur.title;
      return save(cur).then(renderSheet);
    });
  }
  function renderBatchSheet() {
    var added = S.batch.filter(function (x) { return !x.existed; }).length;
    var rows = S.batch.map(function (x) {
      var b = S.books.filter(function (y) { return y.id === x.id; })[0];
      if (!b) return '';
      return '<li><div class="bmeta"><div class="bt">' + esc(b.title || 'Bilgi aranıyor…') + '</div><div class="ba">' +
        esc(b.author || ('ISBN ' + C.formatIsbn(b.isbn))) + '</div></div>' +
        (x.existed ? '<span class="badge gray">Zaten var</span>' :
          '<button class="x" data-undo="' + esc(x.id) + '" aria-label="Geri al">' + ICON_X + '</button>') + '</li>';
    }).join('');
    $('sheet').innerHTML = '<div class="lbl">Bu turdaki kitaplar şöyle işaretlensin</div>' + seg(S.batchStatus, 'data-batch-status') +
      '<div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:17px">Eklenenler</b><span class="muted">' + added + ' kitap</span></div>' +
      '<ul class="batch-list">' + (rows || '<li class="muted small">Henüz barkod okutulmadı.</li>') + '</ul>' +
      '<button class="btn-dark" data-act="close-scan">Bitir</button>';
  }
  function undoBatch(id) {
    DB.remove(id).then(function () {
      S.books = S.books.filter(function (b) { return b.id !== id; });
      S.batch = S.batch.filter(function (x) { return x.id !== id; });
      renderSheet();
    });
  }
  function onSheetClick(e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.dataset.undo) return undoBatch(t.dataset.undo);
    if (t.dataset.status && t.dataset.batchStatus !== undefined) { S.batchStatus = t.dataset.status; return renderSheet(); }
    if (t.dataset.status && t.dataset.draftStatus !== undefined) { draftFromInputs(); S.result.draft.status = t.dataset.status; return renderSheet(); }
    if (t.dataset.status && t.dataset.quickStatus !== undefined) {
      var b = S.result.book; C.setStatus(b, t.dataset.status);
      return save(b).then(function () { toast(C.STATUS_LABEL[b.status] + ' olarak işaretlendi'); renderSheet(); });
    }
  }

  /* ================= YEDEK / İÇE AKTARMA ================= */
  function renderSettings() {
    var missing = S.books.filter(function (b) { return b.isbn && (b.needsInfo || !b.title || !b.author || !b.totalPages); }).length;
    $('missing-info').textContent = missing ? missing + ' kitapta eksik bilgi var · internetten aranır' : 'Eksik bilgisi olan kitap yok';
    Promise.all([DB.getMeta('lastBackup'), navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(null)])
      .then(function (r) {
        $('backup-info').innerHTML = 'Kütüphanede <b>' + S.books.length + '</b> kitap. Son yedek: <b>' + (r[0] ? C.fmtDate(r[0]) : 'hiç alınmadı') + '</b>.<br>' +
          'Veriler yalnızca bu cihazda durur. Ayda bir dışa aktarıp dosyayı saklamanızı öneririz.' +
          (r[1] === false ? '<br>Uygulamayı ana ekrana eklerseniz veriler daha güvenli saklanır.' : '');
      });
    document.querySelectorAll('#import-mode button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === S.importMode); });
    $('version').textContent = 'Kitaplığım v' + VERSION;
  }
  function doExport() {
    var data = JSON.stringify(C.exportData(S.books), null, 1);
    var name = 'kitaplarim-' + C.today() + '.json';
    var file = null;
    try { file = new File([data], name, { type: 'application/json' }); } catch (e) {}
    var done = function () { DB.setMeta('lastBackup', C.today()).then(renderSettings); };
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Kitaplığım yedeği' }).then(done).catch(function (e) {
        if (e && e.name !== 'AbortError') download(data, name, done);
      });
    } else download(data, name, done);
  }
  function download(data, name, done) {
    var url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    var a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('Dosya hazırlandı: ' + name); done();
  }
  function onImportFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var parsed = C.parseImport(String(fr.result));
        var plan = S.importMode === 'replace' ? parsed.books.map(function (b) { return { book: b, kind: b.isbn ? 'new' : 'new-noisbn' }; }) : C.planImport(S.books, parsed.books);
        S.pending = { books: parsed.books, plan: plan, name: file.name, skipped: parsed.skipped };
        renderImport(); show('v-import');
      } catch (e) { toast(e.message, 4000); }
      $('import-file').value = '';
    };
    fr.readAsText(file);
  }
  function renderImport() {
    var P = S.pending, n = { new: 0, exists: 0, noisbn: 0, dup: 0 };
    P.plan.forEach(function (p) { if (p.kind === 'new') n.new++; else if (p.kind === 'exists') n.exists++; else if (p.kind === 'dup') n.dup++; else n.noisbn++; });
    $('imp-file').textContent = P.name + ' · ' + P.books.length + ' kitap' + (P.skipped ? ' · ' + P.skipped + ' satır atlandı' : '') +
      (S.importMode === 'replace' ? ' · TAMAMEN DEĞİŞTİR: mevcut ' + S.books.length + ' kitap silinecek' : '');
    $('imp-stats').innerHTML = '<div class="stat g"><b>' + n.new + '</b><span>Yeni</span></div><div class="stat"><b>' + n.exists + '</b><span>Zaten var</span></div>' +
      '<div class="stat o"><b>' + n.noisbn + '</b><span>ISBN\'siz</span></div><div class="stat"><b>' + n.dup + '</b><span>Dosyada tekrar</span></div>';
    var tag = { 'new': ['Yeni', 'read'], exists: ['Zaten var', 'gray'], 'new-noisbn': ['ISBN yok', 'unread'], dup: ['Tekrar', 'gray'] };
    $('imp-list').innerHTML = P.plan.map(function (p) {
      var b = p.book, t = tag[p.kind];
      return '<li><div class="bmeta"><div class="bt">' + esc(displayTitle(b)) + '</div><div class="ba">' + esc(b.author) + (b.shelf ? ' · ' + esc(b.shelf) : '') +
        ' · ' + C.STATUS_LABEL[b.status] + '</div></div><span class="badge ' + t[1] + '">' + t[0] + '</span></li>';
    }).join('');
    var go = S.importMode === 'replace' ? P.books.length : n.new + n.noisbn;
    $('imp-go').textContent = S.importMode === 'replace' ? go + ' kitapla değiştir' : (go ? go + ' kitabı ekle' + (n.exists ? ', ' + n.exists + ' kitabı birleştir' : '') : (n.exists ? n.exists + ' kitabı birleştir' : 'Eklenecek kitap yok'));
    $('imp-go').disabled = !go && !n.exists;
  }
  function doImport() {
    var P = S.pending;
    if (S.importMode === 'replace' && !confirm('Mevcut ' + S.books.length + ' kitap silinip dosyadaki ' + P.books.length + ' kitap yüklenecek. Emin misiniz?')) return;
    var res = C.applyImport(S.books, P.books, S.importMode);
    DB.replaceAll(res.books).then(function () {
      S.books = res.books; S.pending = null;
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
      var b = todo[i++];
      $('missing-info').textContent = 'Aranıyor… ' + i + ' / ' + todo.length;
      Lookup.lookupIsbn(b.isbn).then(function (res) {
        var info = res.info;
        if (!info) return;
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
    'close-scan': closeScan,
    'next-code': nextCode,
    'add-draft': addDraft,
    'add-anyway': addAnyway,
    'result-detail': function () { Scanner.stop(); openEdit(S.result.book, false, 'scan'); },
    'manual-isbn': function () {
      var v = prompt('ISBN numarasını yazın (10 veya 13 hane):');
      if (!v) return;
      if (!C.toIsbn13(v)) { toast('Geçerli bir ISBN değil'); return; }
      S.lastCode = ''; S.scanBusy = false; onCode(v, true);
    },
    'restart-cam': function () {
      $('frame').classList.remove('warn');
      $('cam-hint').textContent = 'Kamera yeniden başlatılıyor…';
      Scanner.start($('video'), onCode).then(function () {
        $('cam-hint').textContent = 'Kitabın arkasındaki barkodu çerçeveye getirin';
      }).catch(function (e) { $('cam-hint').textContent = e.message; $('frame').classList.add('warn'); });
    },
    'open-menu': function () { $('menu').hidden = false; },
    'close-menu': function () { $('menu').hidden = true; },
    'add-manual': function () { $('menu').hidden = true; openEdit(C.newBook({}), true, 'list'); },
    'open-settings': function () { $('menu').hidden = true; renderSettings(); show('v-settings'); },
    'back': function () { S.edit = null; renderList(); show('v-list'); },
    'save-book': saveEdit,
    'delete-book': deleteEdit,
    'add-log': addLog,
    'export': doExport,
    'do-import': doImport,
    'fill-missing': fillMissing
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act]');
    if (a && ACTIONS[a.dataset.act]) { e.preventDefault(); ACTIONS[a.dataset.act](); return; }
    var f = e.target.closest('[data-filter]');
    if (f) { S.filter = f.dataset.filter; renderList(); return; }
    var o = e.target.closest('[data-open]');
    if (o) { var b = S.books.filter(function (x) { return x.id === o.dataset.open; })[0]; if (b) openEdit(b, false, 'list'); return; }
    var m = e.target.closest('#import-mode button');
    if (m) { S.importMode = m.dataset.mode; renderSettings(); return; }
    if (e.target.id === 'menu') { $('menu').hidden = true; }
  });
  $('edit-form').addEventListener('click', onEditClick);
  $('edit-form').addEventListener('submit', function (e) { e.preventDefault(); });
  $('edit-form').addEventListener('input', function (e) {
    if (e.target.id === 'new-page') {
      var pg = parseInt(e.target.value, 10), last = S.edit.currentPage || 0;
      $('new-calc').textContent = pg >= 0 ? 'Bu kayıtta okunan: ' + Math.max(0, pg - last) + ' sayfa' : 'Bu kayıtta okunan sayfa otomatik hesaplanır.';
    }
  });
  $('edit-form').addEventListener('change', function (e) {
    if (e.target.id === 'cover-input' && e.target.files[0]) {
      collectForm();
      readCover(e.target.files[0]).then(function (url) { S.edit.cover = url; renderEdit(); }).catch(function () { toast('Fotoğraf okunamadı'); });
    }
  });
  $('sheet').addEventListener('click', onSheetClick);
  Scanner.setStatusHandler(function (st) { if (st === 'restart') toast('Kamera donmuştu, yeniden başlatıldı'); });
  $('q').addEventListener('input', function (e) { S.query = e.target.value; renderList(); });
  $('import-file').addEventListener('change', function (e) { if (e.target.files[0]) onImportFile(e.target.files[0]); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && document.querySelector('#v-scan.active')) Scanner.stop();
    else if (!document.hidden && document.querySelector('#v-scan.active')) Scanner.start($('video'), onCode).catch(function () {});
  });

  /* ================= BAŞLAT ================= */
  DB.all().then(function (books) {
    S.books = books.map(C.sanitize);
    renderList();
    DB.persist();
  }).catch(function (e) { toast('Veritabanı açılamadı: ' + e.message, 5000); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  self.__app = { S: S, C: C, onCode: onCode, startScan: startScan, version: VERSION }; // testler için
})();
