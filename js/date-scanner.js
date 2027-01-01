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
  let turn = 0;
  return startCamera(video, {
    width: 1920, height: 1080, onResult, onStatus,
    ready: 'Håll hela datumet i rutan, så stort som möjligt.',
    prepare: () => {},
    read: (_, v) => {
      const dates = readDates(grab(canvas, v), LOOKS[turn++ % LOOKS.length]);
      if (!dates.length) return null;
      const key = dates.join();
      seen.set(key, (seen.get(key) ?? 0) + 1);
      // A date that has passed may be the packing date, so look longer for a later one.
      const passed = daysLeft(dates.at(-1)) < 0;
      const later = [...seen.keys()].some(k => daysLeft(k.split(',').at(-1)) >= 0);
      return seen.get(key) >= (passed ? 5 : 2) && !(passed && later) ? dates : null;
    },
  });
}
