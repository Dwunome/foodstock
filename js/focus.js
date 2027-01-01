// The point of the camera picture that is shown at x, y in the video element, as shares of its width and height.
// The video fills its element, so parts of the picture can be outside it.
export function pointInPicture({ clientWidth: w, clientHeight: h, videoWidth: vw, videoHeight: vh }, x, y) {
  const scale = Math.max(w / vw, h / vh);
  const share = (at, size, full) => Math.min(1, Math.max(0, 0.5 + (at - size / 2) / (full * scale)));
  return { x: share(x, w, vw), y: share(y, h, vh) };
}

const BACK_AFTER = 6000;

// Keeps the camera in focus by itself, and lets the user tap the picture to focus there.
// Returns a function that stops listening.
export function tapToFocus(video, track, onStatus) {
  const can = track.getCapabilities?.() ?? {};
  const modes = can.focusMode ?? [];
  const set = options => track.applyConstraints({ advanced: [options] }).catch(e => console.warn('Focus', e));
  if (modes.includes('continuous')) set({ focusMode: 'continuous' });

  const view = video.parentElement;
  let timer;
  const tap = async event => {
    const box = video.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    if (!modes.includes('single-shot') && !can.pointsOfInterest) {
      onStatus('Webbläsaren låter inte appen ställa in skärpan. Flytta mobilen lite fram och tillbaka.');
      return;
    }
    view.querySelector('.focus')?.remove();
    const ring = document.createElement('div');
    ring.className = 'focus';
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.onanimationend = () => ring.remove();
    view.append(ring);

    clearTimeout(timer);
    const options = {};
    if (can.pointsOfInterest) options.pointsOfInterest = [pointInPicture(video, x, y)];
    if (modes.includes('single-shot')) options.focusMode = 'single-shot';
    await set(options);
    if (modes.includes('continuous') && options.focusMode) timer = setTimeout(() => set({ focusMode: 'continuous' }), BACK_AFTER);
  };
  view.addEventListener('click', tap);
  return () => {
    clearTimeout(timer);
    view.removeEventListener('click', tap);
    view.querySelector('.focus')?.remove();
  };
}
