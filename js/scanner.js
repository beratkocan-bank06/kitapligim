/* Kitaplığım – kamera ile barkod okuma (yerleşik BarcodeDetector varsa o, yoksa ZXing)
 * v0.1.1: yalnız EAN-13 (kitap barkodu), çift başlatma koruması, donan kamerayı otomatik yeniden başlatma */
(function () {
  'use strict';
  var stream = null, rafId = 0, zxReader = null, running = false, token = 0;
  var watch = 0, lastT = -1, stallSince = 0, restarts = 0, curVideo = null, curCb = null, curOpts = {}, onStatus = null;

  function releaseVideo(video) {
    var s = video && video.srcObject;
    if (s && s.getTracks) s.getTracks().forEach(function (t) { t.stop(); });
    if (video) video.srcObject = null;
  }
  function stop() {
    running = false; token++;
    cancelAnimationFrame(rafId); clearInterval(watch);
    if (zxReader) { try { zxReader.reset(); } catch (e) {} zxReader = null; }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    releaseVideo(curVideo);
  }
  var CONSTRAINTS = { video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false };

  function startNative(video, onCode, my, qr) {
    var det = new self.BarcodeDetector({ formats: [qr ? 'qr_code' : 'ean_13'] });
    return navigator.mediaDevices.getUserMedia(CONSTRAINTS).then(function (s) {
      if (my !== token) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; video.srcObject = s;
      return video.play().then(function () {
        var busy = false;
        (function loop() {
          if (!running || my !== token) return;
          if (!busy && video.readyState >= 2) {
            busy = true;
            det.detect(video).then(function (codes) {
              busy = false;
              if (codes && codes.length && running && my === token) onCode(codes[0].rawValue);
            }).catch(function () { busy = false; });
          }
          rafId = requestAnimationFrame(loop);
        })();
      });
    });
  }
  function startZxing(video, onCode, my, qr) {
    var Z = self.ZXing, hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [qr ? Z.BarcodeFormat.QR_CODE : Z.BarcodeFormat.EAN_13]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    zxReader = new Z.BrowserMultiFormatReader(hints, 200);
    return zxReader.decodeFromConstraints(CONSTRAINTS, video, function (result) {
      if (result && running && my === token) onCode(result.getText());
    });
  }

  /* Görüntü 3 sn ilerlemezse (iOS'ta arka plandan dönüşte, kilit ekranında olabiliyor) kamerayı yeniden başlatır. */
  function startWatchdog(video) {
    clearInterval(watch); lastT = -1; stallSince = 0;
    watch = setInterval(function () {
      if (!running || document.hidden) return;
      var t = video.currentTime;
      if (t !== lastT) { lastT = t; stallSince = 0; return; }
      if (!stallSince) { stallSince = Date.now(); return; }
      if (Date.now() - stallSince > 3000 && restarts < 5) {
        restarts++;
        if (onStatus) onStatus('restart');
        start(curVideo, curCb, Object.assign({}, curOpts, { retry: true }));
      }
    }, 1000);
  }

  /** Taramayı başlatır. onCode(text) her okunan barkod için çağrılır. opts: {qr: QR kod okut, retry: iç kullanım} */
  function start(video, onCode, opts) {
    opts = opts || {};
    stop();
    if (!opts.retry) restarts = 0;
    running = true; curVideo = video; curCb = onCode; curOpts = opts;
    var qr = !!opts.qr, want = qr ? 'qr_code' : 'ean_13';
    var my = token;
    video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.muted = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error('Bu tarayıcı kameraya erişemiyor. Safari ile açın ve uygulamayı https adresinden çalıştırın.'));
    }
    var p;
    if ('BarcodeDetector' in self) {
      p = self.BarcodeDetector.getSupportedFormats().then(function (f) {
        return f.indexOf(want) >= 0 ? startNative(video, onCode, my, qr) : startZxing(video, onCode, my, qr);
      }).catch(function () { return startZxing(video, onCode, my, qr); });
    } else p = startZxing(video, onCode, my, qr);
    return p.then(function () { if (my === token) startWatchdog(video); }).catch(function (e) {
      if (my !== token) return;
      stop();
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'))
        throw new Error('Kamera izni verilmedi. Ayarlar › Safari › Kamera bölümünden izin verin.');
      if (e && (e.name === 'NotReadableError' || e.name === 'AbortError'))
        throw new Error('Kamera şu an başka bir uygulamada açık. O uygulamayı kapatıp "Kamerayı yeniden başlat"a dokunun.');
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

  self.Scanner = { start: start, stop: stop, beep: beep, setStatusHandler: function (f) { onStatus = f; } };
})();
