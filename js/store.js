/* Kitaplığım – veri deposu
 * Yerel: IndexedDB (DB).  Bulut: Firebase Firestore, ev kodu ile (anonim giriş, internet yokken de çalışır).
 * Uygulama yalnızca Store'u kullanır; hangisinin etkin olduğu Store.mode ile görünür. */
(function () {
  'use strict';
  var C = self.Core;
  var listeners = [], cache = [], wishes = [], goals = {}, people = C.DEFAULT_PEOPLE.slice();
  var fb = null, fs = null, unsubBooks = null, unsubHouse = null, unsubWishes = null, house = null;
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
  function wishRef(id) { return houseRef(house).collection('wishes').doc(id); }
  function clean(obj) { return JSON.parse(JSON.stringify(obj)); } // undefined alanları atar

  function attachCloud(id) {
    house = id;
    if (unsubBooks) unsubBooks();
    if (unsubHouse) unsubHouse();
    if (unsubWishes) unsubWishes();
    unsubHouse = houseRef(id).onSnapshot(function (d) {
      var data = d.data();
      if (data && Array.isArray(data.people) && data.people.length) people = data.people;
      if (data && data.goals && typeof data.goals === 'object') goals = data.goals;
      emit();
    }, function (e) { Store.lastError = e.message; emit(); });
    unsubWishes = houseRef(id).collection('wishes').onSnapshot(function (snap) {
      wishes = snap.docs.map(function (d) { return C.sanitizeWish(d.data()); }); emit();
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
    wishes: function () { return wishes; },
    goals: function () { return goals; },
    books: function () { return cache; },
    subscribe: function (f) { listeners.push(f); },

    /** Açılış: ev kodu kayıtlıysa buluta, değilse yerel depoya bağlanır. */
    init: function () {
      var saved = lsGet(LS_HOUSE);
      var local = Promise.all([DB.all(), DB.getMeta('people'), DB.allWishes(), DB.getMeta('goals')]).then(function (r) {
        people = Array.isArray(r[1]) && r[1].length ? r[1] : C.DEFAULT_PEOPLE.slice();
        wishes = (r[2] || []).map(C.sanitizeWish); goals = r[3] || {};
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
    putWish: function (w) {
      w = C.sanitizeWish(w);
      var i = wishes.findIndex(function (x) { return x.id === w.id; });
      if (i >= 0) wishes[i] = w; else wishes.push(w);
      emit();
      if (Store.mode === 'cloud' && fs && house) return fire(wishRef(w.id).set(clean(w))).then(function () { return w; });
      return DB.putWish(w).then(function () { return w; });
    },
    removeWish: function (id) {
      wishes = wishes.filter(function (w) { return w.id !== id; }); emit();
      if (Store.mode === 'cloud' && fs && house) return fire(wishRef(id).delete());
      return DB.removeWish(id);
    },
    /** Kişinin yıllık hedefi (0 = hedef yok) */
    setGoal: function (pid, year, n) {
      goals = JSON.parse(JSON.stringify(goals || {}));
      goals[pid] = goals[pid] || {}; goals[pid][String(year)] = Math.max(0, Math.round(+n || 0));
      emit();
      if (Store.mode === 'cloud' && fs && house) {
        var upd = {}; upd['goals.' + pid + '.' + year] = goals[pid][String(year)];
        return fire(houseRef(house).update(upd));
      }
      return DB.setMeta('goals', goals);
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
        return houseRef(id).set({ v: 3, people: people, goals: goals || {}, createdAt: new Date().toISOString() }).then(function () {
          house = id;
          return batchWrite(cache.map(function (b) { return { ref: bookRef(b.id), data: clean(b) }; })
            .concat(wishes.map(function (w) { return { ref: wishRef(w.id), data: clean(w) }; })));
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
        var localGoals = goals || {}, remoteGoals = data.goals || {}, goalUpd = {};
        Object.keys(localGoals).forEach(function (pid) { Object.keys(localGoals[pid] || {}).forEach(function (y) {
          if (!(remoteGoals[pid] && remoteGoals[pid][y])) goalUpd['goals.' + pid + '.' + y] = localGoals[pid][y];
        }); });
        house = id;
        return Promise.all([houseRef(id).collection('books').get(), houseRef(id).collection('wishes').get()]).then(function (snaps) {
          var remote = snaps[0].docs.map(function (x) { return C.sanitize(x.data()); });
          var remoteW = snaps[1].docs.map(function (x) { return C.sanitizeWish(x.data()); });
          var res = C.applyImport(remote, cache, 'merge');
          var wKey = function (w) { return w.person + '|' + (w.isbn || C.norm(w.title)); }, have = {};
          remoteW.forEach(function (w) { have[wKey(w)] = 1; });
          var newW = wishes.filter(function (w) { return !have[wKey(w)]; });
          var ops = res.changed.map(function (b) { return { ref: bookRef(b.id), data: clean(C.sanitize(b)) }; })
            .concat(newW.map(function (w) { return { ref: wishRef(w.id), data: clean(w) }; }));
          return batchWrite(ops).then(function () {
            if (Object.keys(goalUpd).length) return houseRef(id).update(goalUpd);
          }).then(function () { res.wishesAdded = newW.length; return res; });
        });
      }).then(function (res) {
        lsSet(LS_HOUSE, id); Store.mode = 'cloud'; attachCloud(id);
        return res;
      });
    },
    /** Telefonu evden ayırır; evin listesinin bir kopyası bu telefonda kalır. */
    leaveHouse: function () {
      if (unsubBooks) unsubBooks(); if (unsubHouse) unsubHouse(); if (unsubWishes) unsubWishes();
      unsubBooks = unsubHouse = unsubWishes = null; house = null;
      lsSet(LS_HOUSE, null); Store.mode = 'local';
      return Promise.all([DB.replaceAll(cache), DB.setMeta('people', people), DB.replaceWishes(wishes), DB.setMeta('goals', goals)]).then(emit);
    }
  };
  self.Store = Store;
})();
