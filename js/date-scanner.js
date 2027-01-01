import { startCamera } from './scanner.js';
import { readDates } from './read-date.js';

const VENDOR = new URL('../vendor/tesseract/', import.meta.url).href;
// The part of the picture that is read, as shares of the visible video.
// A little more than .frame in style.css, so that text at its edge is included.
const AREA = { width: 1, height: 0.36 };
const WIDTH = 1000;
let engine;

// Text recognition runs on the phone; no picture leaves it. Loaded at first use, about 7 MB.
function loadEngine() {
  engine ??= (async () => {
    const { default: Tesseract } = await import(`${VENDOR}tesseract.esm.min.js`);
    const worker = await Tesseract.createWorker('eng', 1, {
      workerPath: `${VENDOR}worker.min.js`,
      corePath: `${VENDOR}tesseract-core-simd-lstm.wasm.js`,
      langPath: VENDOR.slice(0, -1),
      workerBlobURL: false,
    });
    await worker.setParameters({ tessedit_pageseg_mode: '7' });
    return worker;
  })();
  engine.catch(() => { engine = null; }); // try again next time
  return engine;
}

// Copies the part of the video to read.
function grab(canvas, video) {
  const scale = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
  const w = video.clientWidth * AREA.width / scale, h = video.clientHeight * AREA.height / scale;
  canvas.width = WIDTH;
  canvas.height = Math.round(WIDTH * h / w);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

// Calls onResult with the possible dates once two pictures gave the same answer.
export function scanDate(video, onResult, onStatus) {
  const canvas = document.createElement('canvas');
  const seen = new Map();
  let turn = 0;
  return startCamera(video, {
    width: 1920, height: 1080, onResult, onStatus,
    ready: 'Håll hela datumet i rutan.',
    prepare: () => { onStatus('Förbereder datumläsning …'); return loadEngine(); },
    read: async (worker, v) => {
      const recognize = async line => (await worker.recognize(line)).data.text;
      const dates = await readDates(grab(canvas, v), recognize, ++turn % 3 === 0);
      if (!dates.length) return null;
      const key = dates.join();
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return seen.get(key) >= 2 ? dates : null;
    },
  });
}
