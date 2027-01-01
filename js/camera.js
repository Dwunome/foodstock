const SAVED = 'foodstock.camera';
const wait = ms => new Promise(r => setTimeout(r, ms));
let searched = false;

const focusModes = stream => stream.getVideoTracks()[0].getCapabilities?.().focusMode ?? [];

// Some phones need a moment before they tell what the camera can do.
async function canFocus(stream) {
  for (let i = 0; i < 6; i++) {
    if (focusModes(stream).includes('continuous')) return true;
    await wait(150);
  }
  return false;
}

export const closeCamera = stream => stream?.getTracks().forEach(t => t.stop());

// Opens a camera on the back of the phone. Phones with several often start with a wide angle camera that
// cannot focus. Then the others are tried once, and the first that can focus is remembered.
export async function openCamera(size, isStopped = () => false) {
  const get = video => navigator.mediaDevices.getUserMedia({ video });
  // Chrome only lets the app zoom when it asks for that from the start.
  const zoom = navigator.mediaDevices.getSupportedConstraints?.().zoom && { zoom: true };
  const open = which => get({ ...which, ...size, ...zoom }).catch(e => {
    if (zoom) return get({ ...which, ...size });
    throw e;
  });
  const byId = id => open({ deviceId: { exact: id } });
  const standard = () => open({ facingMode: 'environment' });

  const saved = localStorage[SAVED];
  let stream;
  if (saved) stream = await byId(saved).catch(() => { delete localStorage[SAVED]; });
  stream ??= await standard();
  if (searched || isStopped() || await canFocus(stream)) return stream;

  searched = true;
  const first = stream.getVideoTracks()[0].getSettings().deviceId;
  const others = (await navigator.mediaDevices.enumerateDevices())
    .filter(d => d.kind === 'videoinput' && d.deviceId && d.deviceId !== first && /back|rear|environment|bak/i.test(d.label));
  if (!others.length) return stream;
  // A phone can seldom have two cameras open at once.
  closeCamera(stream);
  for (const { deviceId } of others) {
    if (isStopped()) break;
    const other = await byId(deviceId).catch(() => null);
    if (!other) continue;
    if (await canFocus(other)) {
      localStorage[SAVED] = deviceId;
      return other;
    }
    closeCamera(other);
  }
  return standard();
}

// What to send when the focus does not work.
export async function cameraInfo(stream) {
  const track = stream.getVideoTracks()[0], { width, height } = track.getSettings();
  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  const browser = navigator.userAgent.match(/(SamsungBrowser|Firefox|EdgA|OPR|Chrome)\/\d+/)?.[0] ?? 'okänd webbläsare';
  return `${track.label || 'kamera'}, ${width}×${height}, skärpa: ${focusModes(stream).join('/') || 'saknas'}, ${cameras.length} kameror, ${browser}`;
}
