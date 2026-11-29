/* Kitaplığım – IndexedDB depolama (veriler yalnızca bu cihazda) */
(function () {
  'use strict';
  var DB_NAME = 'kitapligim', VER = 2, db = null;

  function open() {
    if (db) return Promise.resolve(db);
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DB_NAME, VER);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains('books')) {
          var s = d.createObjectStore('books', { keyPath: 'id' });
          s.createIndex('isbn', 'isbn', { unique: false });
        }
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
        if (!d.objectStoreNames.contains('wishes')) d.createObjectStore('wishes', { keyPath: 'id' }); // v0.3
      };
      r.onsuccess = function () { db = r.result; res(db); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function tx(store, mode, fn) {
    return open().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store, mode), s = t.objectStore(store), out;
        out = fn(s);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
        t.onabort = function () { rej(t.error || new Error('İşlem iptal edildi')); };
      });
    });
  }

  var DB = {
    all: function () { return tx('books', 'readonly', function (s) { return s.getAll(); }); },
    put: function (book) {
      book.updatedAt = new Date().toISOString();
      return tx('books', 'readwrite', function (s) { s.put(book); }).then(function () { return book; });
    },
    remove: function (id) { return tx('books', 'readwrite', function (s) { s.delete(id); }); },
    replaceAll: function (books) {
      return tx('books', 'readwrite', function (s) { s.clear(); books.forEach(function (b) { s.put(b); }); });
    },
    putMany: function (books) {
      return tx('books', 'readwrite', function (s) { books.forEach(function (b) { s.put(b); }); });
    },
    allWishes: function () { return tx('wishes', 'readonly', function (s) { return s.getAll(); }); },
    putWish: function (w) { return tx('wishes', 'readwrite', function (s) { s.put(w); }); },
    removeWish: function (id) { return tx('wishes', 'readwrite', function (s) { s.delete(id); }); },
    replaceWishes: function (list) { return tx('wishes', 'readwrite', function (s) { s.clear(); list.forEach(function (w) { s.put(w); }); }); },
    getMeta: function (k) {
      return tx('meta', 'readonly', function (s) { return s.get(k); }).then(function (r) { return r ? r.v : null; });
    },
    setMeta: function (k, v) { return tx('meta', 'readwrite', function (s) { s.put({ k: k, v: v }); }); },
    persist: function () {
      if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(function () { return false; });
      return Promise.resolve(false);
    }
  };
  self.DB = DB;
})();
