/* Kitaplığım – fotoğraftan yazı okuma (Tesseract.js, Türkçe, tamamen telefonda; fotoğraf hiçbir yere gönderilmez) */
(function () {
  'use strict';
  var workerP = null;

  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (self.Tesseract) return res();
      var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Yazı okuma modülü yüklenemedi')); };
      document.head.appendChild(s);
    });
  }
  function getWorker(onProgress) {
    if (!workerP) {
      workerP = loadScript('vendor/ocr/tesseract.min.js').then(function () {
        var base = new URL('vendor/ocr/', location.href).href;
        return self.Tesseract.createWorker('tur', 1, {
          workerPath: base + 'worker.min.js', corePath: base, langPath: base.replace(/\/$/, ''), gzip: true,
          logger: function (m) { if (onProgress && m && typeof m.progress === 'number') onProgress(m.status, m.progress); }
        });
      }).catch(function (e) { workerP = null; throw e; });
    }
    return workerP;
  }

  /** Görseli okumaya uygun hale getirir: en uzun kenar ≤1600 px, gri ton, kontrast germe; invert=true ise ters çevirir. */
  function prepare(img, invert, max, whiteMask) {
    max = max || 1600;
    var sc = Math.min(1, max / Math.max(img.width, img.height));
    var w = Math.round(img.width * sc), h = Math.round(img.height * sc);
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, w, h);
    var d = cx.getImageData(0, 0, w, h), p = d.data, lo = 255, hi = 0, i, g;
    if (whiteMask) {
      // kapaklardaki beyaz/açık renk büyük yazılar: parlak ve renksiz pikseller siyah, gerisi beyaz
      for (i = 0; i < p.length; i += 4) {
        var mx = Math.max(p[i], p[i + 1], p[i + 2]), mn = Math.min(p[i], p[i + 1], p[i + 2]);
        g = (mn > 185 && mx - mn < 40) ? 0 : 255;
        p[i] = p[i + 1] = p[i + 2] = g;
      }
      cx.putImageData(d, 0, 0);
      return cv;
    }
    for (i = 0; i < p.length; i += 4) { g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; p[i] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
    var k = hi > lo ? 255 / (hi - lo) : 1;
    for (i = 0; i < p.length; i += 4) { g = (p[i] - lo) * k; if (invert) g = 255 - g; p[i] = p[i + 1] = p[i + 2] = g; }
    cx.putImageData(d, 0, 0);
    return cv;
  }
  function fileToImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { res(img); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); };
      img.onerror = function () { rej(new Error('Fotoğraf açılamadı')); };
      img.src = url;
    });
  }
  function clean(t) {
    return String(t || '').replace(/[|_~=<>{}\[\]\\“”"»«©®]/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^[^\p{L}\d'’]+|[^\p{L}\d'’.!?)]+$/gu, '').replace(/[.:;,—–-]+$/, '').trim();
  }
  function useful(t) {
    var letters = (t.match(/[A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû]/g) || []).length;
    return t.length >= 2 && letters >= 2 && letters / t.length >= 0.5;
  }
  function linesOf(data, min) {
    var out = [];
    (data.blocks || []).forEach(function (b) {
      (b.paragraphs || []).forEach(function (p) {
        (p.lines || []).forEach(function (l) {
          var t = clean(l.text);
          if (l.confidence >= min && useful(t)) out.push({ text: t, conf: Math.round(l.confidence), h: l.bbox ? l.bbox.y1 - l.bbox.y0 : 0, y: l.bbox ? l.bbox.y0 : 0 });
        });
      });
    });
    return out;
  }

  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 1; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  /** Benzer okumaları (MAGGİE / MAKİE) gruplar, her gruptan en güvenilir olanı tutar. */
  function dedupe(lines) {
    var groups = [];
    lines.forEach(function (l) {
      var k = self.Core.norm(l.text).replace(/ /g, '');
      if (!k) return;
      var g = groups.filter(function (g) { return lev(g.k, k) <= Math.max(1, Math.floor(Math.max(g.k.length, k.length) * 0.3)); })[0];
      if (!g) groups.push({ k: k, best: l, n: 1, y: l.y });
      else { g.n++; if (l.conf > g.best.conf) { g.best = l; g.k = k; } }
    });
    return groups.filter(function (g) { return g.best.conf >= 45 || g.n >= 2 && g.best.conf >= 30; })
      .sort(function (a, b) { return b.best.h - a.best.h || a.y - b.y; }).map(function (g) { return g.best; }); // iri yazı önce
  }

  /** Fotoğraftaki satırları döndürür: [{text, conf, h, y}].
   *  Geçişler: 1) normal (iç kapak, koyu yazı)  2-4) beyaz yazı maskesi, üç ölçekte (süslü kapaklardaki iri açık renk harfler). */
  function readLines(file, onProgress) {
    var t0 = Date.now();
    return Promise.all([fileToImage(file), getWorker(onProgress)]).then(function (r) {
      var img = r[0], w = r[1], res = [];
      var passes = [{ max: 1600, mask: false, psm: '3', min: 45 }, { max: 350, mask: true, psm: '11', min: 30 },
        { max: 450, mask: true, psm: '11', min: 30 }, { max: 550, mask: true, psm: '11', min: 30 }];
      return passes.reduce(function (pr, ps, k) {
        return pr.then(function () {
          if (onProgress) onProgress('Okunuyor', k / passes.length);
          return w.setParameters({ tessedit_pageseg_mode: ps.psm }).then(function () {
            return w.recognize(prepare(img, false, ps.max, ps.mask), {}, { blocks: true });
          }).then(function (x) {
            var sc = Math.min(1, ps.max / Math.max(img.width, img.height));
            res = res.concat(linesOf(x.data, ps.min).map(function (l) { l.h = Math.round(l.h / sc); l.y = Math.round(l.y / sc); return l; }));
          });
        });
      }, Promise.resolve()).then(function () {
        return { lines: dedupe(res), ms: Date.now() - t0 };
      });
    });
  }
  /** Seçilen satırları ad/yazar biçimine getirir: BÜYÜK HARF → Başlık Biçimi (Türkçe kurallarla). */
  function titleCase(s) {
    if (s !== s.toLocaleUpperCase('tr-TR')) return s;
    return s.split(' ').map(function (w) {
      w = w.toLocaleLowerCase('tr-TR');
      var m = /^(\p{L})(['’])(\p{L})(.*)$/u.exec(w); // O'Farrell, D'Artagnan
      if (m) return m[1].toLocaleUpperCase('tr-TR') + m[2] + m[3].toLocaleUpperCase('tr-TR') + m[4];
      return w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1);
    }).join(' ');
  }
  self.Ocr = { _prepare: prepare, _dedupe: dedupe, _lev: lev, readLines: readLines, titleCase: titleCase, preload: function () { return getWorker(); } };
})();
