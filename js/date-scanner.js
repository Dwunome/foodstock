import { startCamera } from './scanner.js';
import { LOOKS, readDates } from './read-date.js';
import { daysLeft } from './dates.js';

// The part of the picture that is read, as shares of the visible video.
// A little more than .frame in style.css, so that text at its edge is included.
const AREA = { width: 1, height: 0.36 };
const WIDTH = 1000;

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

// Calls onResult with the possible dates once several pictures gave the same answer. No picture leaves the phone.
export function scanDate(video, onResult, onStatus) {
  const canvas = document.createElement('canvas');
  const seen = new Map();
  let turn = 0, best = 0, good = null, again = false;
  return startCamera(video, {
    width: 1920, height: 1080, onResult, onStatus,
    ready: 'Håll hela datumet i rutan, så stort som möjligt. Tryck på bilden för skärpa.',
    prepare: () => {},
    read: (_, v) => {
      // Every second time, look in the way that found a date last.
      again = good && !again;
      const look = again ? good : LOOKS[turn++ % LOOKS.length];
      const { dates, whole } = readDates(grab(canvas, v), look);
      if (!dates.length) return null;
      good = look;
      // A date that has passed may be the packing date, and one without a year may be half a date.
      // Look longer then, and prefer anything better that turns up.
      const passed = daysLeft(dates.at(-1)) < 0;
      const quality = (whole ? 2 : 0) + (passed ? 0 : 1);
      best = Math.max(best, quality);
      if (quality < best) return null;
      const key = dates.join();
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return seen.get(key) >= (quality === 3 ? 2 : 5) ? dates : null;
    },
  });
}
