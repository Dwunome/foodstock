import { openCamera, closeCamera, cameraInfo } from './camera.js';
import { tapToFocus } from './focus.js';

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

// Starts the camera and calls read() repeatedly until it returns a result, which goes to onResult.
// prepare() loads what read() needs. Returns a function that stops everything.
export function startCamera(video, { width, height, ready, prepare, read, onResult, onStatus }) {
  const size = { width: { ideal: width }, height: { ideal: height } };
  let stopped = false, paused = false, stream, stopFocus;
  const stop = () => {
    stopped = true;
    stopFocus?.();
    closeCamera(stream);
    video.srcObject = null;
  };
  const start = async () => {
    stream = await openCamera(size, () => stopped);
    if (stopped) return stop();
    video.srcObject = stream;
    await video.play();
    if (stopped) return stop();
    stopFocus = tapToFocus(video, stream.getVideoTracks()[0], { onStatus, ready, restart });
  };
  // A camera that cannot be told to focus does it when it starts.
  const restart = async () => {
    if (paused) return;
    paused = true;
    onStatus('Startar om kameran för skärpans skull …');
    const info = await cameraInfo(stream);
    stopFocus();
    closeCamera(stream);
    try {
      await start();
      if (!stopped) onStatus(`${ready} (${info})`);
    } catch (e) {
      if (stopped) return;
      console.error(e);
      stop();
      onStatus('Kameran kunde inte startas om. Stäng och försök igen.');
    }
    paused = false;
  };
  (async () => {
    onStatus('Startar kameran …');
    try {
      if (!navigator.mediaDevices) throw new Error('No camera access without https');
      await start();
      if (stopped) return;
    } catch (e) {
      if (stopped) return;
      stop();
      onStatus(e.name === 'NotAllowedError'
        ? 'Appen får inte använda kameran. Tillåt den i webbläsarens inställningar, eller skriv själv.'
        : 'Kameran kunde inte startas. Skriv själv i stället.');
      return;
    }
    try {
      const tool = await prepare();
      if (stopped) return;
      onStatus(ready);
      while (!stopped) {
        let result = null;
        try {
          if (!paused && video.readyState >= 2) result = await read(tool, video);
        } catch (e) {
          if (!paused) throw e;
        }
        if (stopped) return;
        if (result) { stop(); navigator.vibrate?.(80); onResult(result); return; }
        await new Promise(r => setTimeout(r, 100));
      }
    } catch (e) {
      if (stopped) return;
      console.error(e);
      stop();
      onStatus('Skanningen kunde inte starta. Skriv själv i stället.');
    }
  })();
  return stop;
}

export const scanBarcode = (video, onResult, onStatus) => startCamera(video, {
  width: 1920, height: 1080, onResult, onStatus,
  ready: 'Håll streckkoden framför kameran. Tryck på bilden för skärpa.',
  prepare: () => new BarcodeDetector({ formats: FORMATS }),
  read: async (detector, v) => (await detector.detect(v))[0]?.rawValue,
});
