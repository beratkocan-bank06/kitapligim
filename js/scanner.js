/* Kitaplığım – kamera ile barkod okuma (yerleşik BarcodeDetector varsa o, yoksa ZXing) */
(function () {
  'use strict';
  var stream = null, rafId = 0, zxReader = null, running = false;

  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
    if (zxReader) { try { zxReader.reset(); } catch (e) {} zxReader = null; }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
  }

  function startNative(video, onCode) {
    var det = new self.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] });
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
      .then(function (s) {
        stream = s; video.srcObject = s;
        return video.play();
      }).then(function () {
        var busy = false;
        (function loop() {
          if (!running) return;
          if (!busy && video.readyState >= 2) {
            busy = true;
            det.detect(video).then(function (codes) {
              busy = false;
              if (codes && codes.length && running) onCode(codes[0].rawValue);
            }).catch(function () { busy = false; });
          }
          rafId = requestAnimationFrame(loop);
        })();
      });
  }

  function startZxing(video, onCode) {
    var Z = self.ZXing;
    var hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    zxReader = new Z.BrowserMultiFormatReader(hints, 250);
    return zxReader.decodeFromConstraints(
      { video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false },
      video,
      function (result) { if (result && running) onCode(result.getText()); }
    );
  }

  /** Taramayı başlatır. onCode(text) her okunan barkod için çağrılır. */
  function start(video, onCode) {
    stop();
    running = true;
    video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.muted = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error('Bu tarayıcı kameraya erişemiyor. Safari ile açın ve uygulamayı https adresinden çalıştırın.'));
    }
    var p;
    if ('BarcodeDetector' in self) {
      p = self.BarcodeDetector.getSupportedFormats().then(function (f) {
        return f.indexOf('ean_13') >= 0 ? startNative(video, onCode) : startZxing(video, onCode);
      }).catch(function () { return startZxing(video, onCode); });
    } else p = startZxing(video, onCode);
    return p.catch(function (e) {
      stop();
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'))
        throw new Error('Kamera izni verilmedi. Ayarlar › Safari › Kamera bölümünden izin verin.');
      throw new Error('Kamera açılamadı: ' + (e && e.message || e));
    });
  }

  function beep() {
    try {
      var C = self.AudioContext || self.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 1400; g.gain.value = 0.08; o.connect(g); g.connect(c.destination);
      o.start(); o.stop(c.currentTime + 0.09); setTimeout(function () { c.close(); }, 300);
    } catch (e) {}
    if (navigator.vibrate) navigator.vibrate(60);
  }

  self.Scanner = { start: start, stop: stop, beep: beep };
})();
