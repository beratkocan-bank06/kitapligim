/* Kitaplığım – veri deposu
 * Yerel: IndexedDB (DB).  Bulut: Firebase Firestore, ev kodu ile (anonim giriş, internet yokken de çalışır).
 * Uygulama yalnızca Store'u kullanır; hangisinin etkin olduğu Store.mode ile görünür. */
(function () {
  'use strict';
  var C = self.Core;
  var listeners = [], cache = [], people = C.DEFAULT_PEOPLE.slice();
  var fb = null, fs = null, unsubBooks = null, unsubHouse = null, house = null;
  var LS_HOUSE = 'kitapligim.house';

  function emit() { listeners.forEach(function (f) { try { f(cache, people); } catch (e) { console.error(e); } }); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }

  /* ---------- Firebase ---------- */
  function cfg() { return self.KITAPLIGIM_FIREBASE || null; }
  function ensureFirebase() {
    if (fs) return Promise.resolve();
    if (!cfg()) return Promise.reject(new Error('Eşitleme kurulmamış (config.js içinde Firebase ayarları yok).'));
    if (!self.firebase) return Promise.reject(new Error('Firebase kütüphanesi yüklenemedi.'));
    fb = self.firebase.apps.length ? self.firebase.app() : self.firebase.initializeApp(cfg());
    fs = fb.firestore();
    var emu = self.KITAPLIGIM_EMULATOR;
    if (emu) { fs.useEmulator(emu.host, emu.firestorePort); fb.auth().useEmulator('http://' + emu.host + ':' + emu.authPort, { disableWarnings: true }); }
    var p = fs.enablePersistence({ synchronizeTabs: true }).catch(function () { /* başka sekme açık / desteklenmiyor: bellekte çalışır */ });
    return p.then(function () {
      if (fb.auth().currentUser) return;
      return fb.auth().signInAnonymously();
    });
  }
  function houseRef(id) { return fs.collection('households').doc(id); }
  function bookRef(id) { return houseRef(house).collection('books').doc(id); }
  function clean(obj) { return JSON.parse(JSON.stringify(obj)); } // undefined alanları atar

  function attachCloud(id) {
    house = id;
    if (unsubBooks) unsubBooks();
    if (unsubHouse) unsubHouse();
    unsubHouse = houseRef(id).onSnapshot(function (d) {
      var data = d.data();
      if (data && Array.isArray(data.people) && data.people.length) { people = data.people; emit(); }
    }, function (e) { Store.lastError = e.message; emit(); });
    unsubBooks = houseRef(id).collection('books').onSnapshot({ includeMetadataChanges: true }, function (snap) {
      cache = snap.docs.map(function (d) { return C.sanitize(d.data()); });
      Store.pending = snap.metadata.hasPendingWrites;
      Store.fromCache = snap.metadata.fromCache;
      Store.lastSync = snap.metadata.fromCache ? Store.lastSync : new Date();
      emit();
    }, function (e) { Store.lastError = e.message; emit(); });
  }
  /** Firestore yazması önce telefonda uygulanır; sunucu onayı (çevrimdışıyken gelmez) beklenmez, hata olursa bildirilir. */
  function fire(p) {
    p.catch(function (e) { Store.lastError = e.message; emit(); });
    return Promise.resolve();
  }
  function chunks(arr, n) { var o = []; for (var i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; }
  function batchWrite(ops) {
    // Firestore toplu yazma sınırı 500; 400'lük parçalar
    return chunks(ops, 400).reduce(function (p, part) {
      return p.then(function () {
        var b = fs.batch();
        part.forEach(function (op) { if (op.del) b.delete(op.ref); else b.set(op.ref, op.data, op.merge ? { merge: true } : undefined); });
        return b.commit();
      });
    }, Promise.resolve());
  }

  var Store = {
    mode: 'local', pending: false, fromCache: false, lastSync: null, lastError: '',
    syncAvailable: function () { return !!cfg(); },
    houseId: function () { return house; },
    people: function () { return people; },
    books: function () { return cache; },
    subscribe: function (f) { listeners.push(f); },

    /** Açılış: ev kodu kayıtlıysa buluta, değilse yerel depoya bağlanır. */
    init: function () {
      var saved = lsGet(LS_HOUSE);
      var local = Promise.all([DB.all(), DB.getMeta('people')]).then(function (r) {
        people = Array.isArray(r[1]) && r[1].length ? r[1] : C.DEFAULT_PEOPLE.slice();
        // v0.1'den gelen kayıtlar: okuma bilgisi ve sahiplik Berat'a
        cache = r[0].map(function (b) { return C.sanitize(b, { migrateTo: 'berat', defaultOwner: 'berat' }); });
      });
      return local.then(function () {
        if (!saved || !cfg()) { Store.mode = 'local'; emit(); return; }
        Store.mode = 'cloud'; emit(); // yerel kopya hemen görünür, bulut gelince güncellenir
        return ensureFirebase().then(function () { attachCloud(saved); })
          .catch(function (e) { Store.lastError = e.message; emit(); });
      });
    },

    /** Kitabı kaydeder. reader verilirse bulutta yalnız o kişinin okuma kaydı üzerine yazılır (eşzamanlı düzenlemede başkasınınki silinmez). */
    put: function (book, reader) {
      book = C.sanitize(book);
      book.updatedAt = new Date().toISOString();
      var i = cache.findIndex(function (b) { return b.id === book.id; });
      if (i >= 0) cache[i] = book; else cache.push(book);
      if (Store.mode === 'cloud' && fs && house) {
        var data = clean(book), isNew = i < 0;
        if (!isNew && reader) {
          var rd = {}; rd[reader] = book.reads[reader] || C.emptyRead(); data.reads = rd;
          emit(); return fire(bookRef(book.id).set(data, { merge: true })).then(function () { return book; });
        }
        emit(); return fire(bookRef(book.id).set(data)).then(function () { return book; });
      }
      emit();
      return DB.put(book).then(function () { return book; });
    },
    remove: function (id) {
      cache = cache.filter(function (b) { return b.id !== id; });
      emit();
      if (Store.mode === 'cloud' && fs && house) return fire(bookRef(id).delete());
      return DB.remove(id);
    },
    /** İçe aktarma: changed listesini yazar; replace=true ise listede olmayanları siler. */
    writeMany: function (all, changed, replace) {
      if (Store.mode === 'cloud' && fs && house) {
        var keep = {}, ops = [];
        all.forEach(function (b) { keep[b.id] = 1; });
        if (replace) cache.forEach(function (b) { if (!keep[b.id]) ops.push({ del: true, ref: bookRef(b.id) }); });
        (replace ? all : changed).forEach(function (b) { ops.push({ ref: bookRef(b.id), data: clean(C.sanitize(b)) }); });
        cache = all.slice(); emit();
        return fire(batchWrite(ops));
      }
      cache = all.slice(); emit();
      return DB.replaceAll(cache);
    },
    setPeople: function (list) {
      people = list; emit();
      if (Store.mode === 'cloud' && fs && house) return fire(houseRef(house).set({ people: list }, { merge: true }));
      return DB.setMeta('people', list);
    },

    /* ---------- Ev (eşitleme) ---------- */
    /** Yeni ev oluşturur, bu telefondaki kitapları buluta yükler. */
    createHouse: function () {
      return ensureFirebase().then(function () {
        var id = C.newHouseCode();
        return houseRef(id).set({ v: 2, people: people, createdAt: new Date().toISOString() }).then(function () {
          house = id;
          return batchWrite(cache.map(function (b) { return { ref: bookRef(b.id), data: clean(b) }; }));
        }).then(function () {
          lsSet(LS_HOUSE, id); Store.mode = 'cloud'; attachCloud(id); return id;
        });
      });
    },
    /** Var olan eve katılır; bu telefonda kitap varsa evin listesiyle birleştirir (mükerrer eklenmez). */
    joinHouse: function (id) {
      return ensureFirebase().then(function () {
        return houseRef(id).get();
      }).then(function (d) {
        if (!d.exists) throw new Error('Bu ev kodu bulunamadı. Kodu kontrol edin.');
        var data = d.data();
        if (Array.isArray(data.people) && data.people.length) people = data.people;
        house = id;
        return houseRef(id).collection('books').get().then(function (snap) {
          var remote = snap.docs.map(function (x) { return C.sanitize(x.data()); });
          var res = C.applyImport(remote, cache, 'merge');
          return batchWrite(res.changed.map(function (b) { return { ref: bookRef(b.id), data: clean(C.sanitize(b)) }; }))
            .then(function () { return res; });
        });
      }).then(function (res) {
        lsSet(LS_HOUSE, id); Store.mode = 'cloud'; attachCloud(id);
        return res;
      });
    },
    /** Telefonu evden ayırır; evin listesinin bir kopyası bu telefonda kalır. */
    leaveHouse: function () {
      if (unsubBooks) unsubBooks(); if (unsubHouse) unsubHouse();
      unsubBooks = unsubHouse = null; house = null;
      lsSet(LS_HOUSE, null); Store.mode = 'local';
      return Promise.all([DB.replaceAll(cache), DB.setMeta('people', people)]).then(emit);
    }
  };
  self.Store = Store;
})();
