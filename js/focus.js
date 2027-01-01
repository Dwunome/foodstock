// The point of the camera picture that is shown at x, y in the video element, as shares of its width and height.
// The video fills its element, so parts of the picture can be outside it.
export function pointInPicture({ clientWidth: w, clientHeight: h, videoWidth: vw, videoHeight: vh }, x, y) {
  const scale = Math.max(w / vw, h / vh);
  const share = (at, size, full) => Math.min(1, Math.max(0, 0.5 + (at - size / 2) / (full * scale)));
  return { x: share(x, w, vw), y: share(y, h, vh) };
}

// Chrome on Android wants the point as the camera sees it. The camera sits a quarter turn from the screen
// of an upright phone. angle is how far the screen is turned, as in screen.orientation.
export function pointOnSensor({ x, y }, angle) {
  return { 0: { x: y, y: 1 - x }, 90: { x, y }, 180: { x: 1 - y, y: x }, 270: { x: 1 - x, y: 1 - y } }[angle] ?? { x, y };
}

const NEAR = 0.1; // metres
const wait = ms => new Promise(r => setTimeout(r, ms));

// Keeps the camera in focus by itself, and lets the user tap the picture to focus there.
// Returns a function that stops listening.
export function tapToFocus(video, track, { onStatus, ready }) {
  const can = track.getCapabilities?.() ?? {};
  const modes = can.focusMode ?? [];
  // This one is not listed among the capabilities.
  const points = !!navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest;
  const set = options => track.applyConstraints({ advanced: [options] }).catch(e => console.warn('Focus', e));
  if (modes.includes('continuous')) set({ focusMode: 'continuous' });

  const view = video.parentElement;
  let taps = 0;
  const tap = async event => {
    const box = video.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    if (!modes.includes('continuous')) {
      onStatus('Mobilen låter inte appen ställa in skärpan. Flytta mobilen lite fram och tillbaka.');
      return;
    }
    view.querySelector('.focus')?.remove();
    const ring = document.createElement('div');
    ring.className = 'focus';
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.onanimationend = () => ring.remove();
    view.append(ring);
    onStatus('Ställer in skärpan …');

    const turn = ++taps;
    // Chrome on Android never starts "single-shot" focusing. Moving the lens to near by hand and then
    // letting go makes the camera search again.
    if (modes.includes('manual') && can.focusDistance) {
      const { min, max } = can.focusDistance;
      await set({ focusMode: 'manual', focusDistance: Math.min(max, Math.max(min, NEAR)) });
      await wait(300);
      if (turn !== taps) return;
    }
    const at = pointOnSensor(pointInPicture(video, x, y), screen.orientation?.angle ?? 0);
    await set({ focusMode: 'continuous', ...(points && { pointsOfInterest: [at] }) });
    await wait(1200);
    if (turn === taps) onStatus(ready);
  };
  view.addEventListener('click', tap);
  return () => {
    taps++;
    view.removeEventListener('click', tap);
    view.querySelector('.focus')?.remove();
  };
}
