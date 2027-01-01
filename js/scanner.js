const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

// Starts the camera and calls onCode once. Returns a function that stops it.
export function startScanner(video, onCode, onStatus) {
  let stopped = false, stream;
  const stop = () => {
    stopped = true;
    stream?.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  };
  (async () => {
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices) {
      onStatus('Kameraskanning stöds inte här. Använd Chrome på Android via https, eller skriv koden.');
      return;
    }
    onStatus('Startar kameran …');
    try {
      const detector = new BarcodeDetector({ formats: FORMATS });
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (stopped) return stop();
      video.srcObject = stream;
      await video.play();
      onStatus('Håll streckkoden framför kameran.');
      while (!stopped) {
        const [hit] = await detector.detect(video);
        if (stopped) return;
        if (hit) { stop(); navigator.vibrate?.(80); onCode(hit.rawValue); return; }
        await new Promise(r => setTimeout(r, 120));
      }
    } catch (e) {
      if (stopped) return;
      stop();
      onStatus(e.name === 'NotAllowedError'
        ? 'Appen får inte använda kameran. Tillåt den i webbläsarens inställningar, eller skriv koden.'
        : 'Kameran kunde inte startas. Skriv koden i stället.');
    }
  })();
  return stop;
}
