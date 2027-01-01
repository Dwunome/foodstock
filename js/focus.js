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

// The zoom steps to offer, as { label, value }. normal is the zoom the camera starts with.
export function zoomSteps({ min, max } = {}, normal = min) {
  const steps = [1, 2, 3].map(n => ({ label: `${n}×`, value: n * normal })).filter(s => s.value <= max);
  return steps.length > 1 ? steps : [];
}

// Keeps the camera in focus by itself, and lets the user tap the picture to focus there, or zoom with a button.
// Returns a function that stops listening.
export function tapToFocus(video, track, { onStatus, ready, restart }) {
  // This one is not listed among the capabilities.
  const points = !!navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest;
  // New settings replace all the earlier ones, so the zoom goes along every time.
  let zoom = {};
  const set = options => track.applyConstraints({ advanced: [{ ...zoom, ...options }] }).catch(e => console.warn('Focus', e));
  const view = video.parentElement;
  const steps = zoomSteps(track.getCapabilities?.().zoom, track.getSettings?.().zoom);
  const saved = `foodstock.zoom.${video.id}`;
  const button = document.createElement('button');
  const show = label => {
    const step = steps.find(s => s.label === label) ?? steps[0];
    zoom = { zoom: step.value };
    button.textContent = step.label;
    button.setAttribute('aria-label', `Zoom ${step.label}, tryck för att ändra`);
  };
  if (steps.length) {
    button.type = 'button';
    button.className = 'zoom';
    button.onclick = event => {
      event.stopPropagation();
      show(steps[(steps.findIndex(s => s.label === button.textContent) + 1) % steps.length].label);
      localStorage[saved] = button.textContent;
      set({ focusMode: 'continuous' });
    };
    show(localStorage[saved]);
    view.append(button);
  }
  // Has no effect on cameras that cannot.
  set({ focusMode: 'continuous' });

  let taps = 0;
  const tap = async event => {
    const box = video.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    view.querySelector('.focus')?.remove();
    const ring = document.createElement('div');
    ring.className = 'focus';
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.onanimationend = () => ring.remove();
    view.append(ring);
    const can = track.getCapabilities?.() ?? {};
    const modes = can.focusMode ?? [];
    if (!modes.includes('continuous')) return restart();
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
    button.remove();
    view.querySelector('.focus')?.remove();
  };
}
