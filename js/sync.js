// Shares the stock through the Apps Script in google/Code.gs.
const SCRIPT_URL = /^https:\/\/script\.google\.com\/[\w\-./]+\/exec$/;

// Reads a link like https://.../foodstock/#connect=<script url>&key=<key>. Returns null when it is not valid.
export function parseLink(text) {
  const params = new URLSearchParams(text.slice(text.indexOf('#') + 1).trim());
  const url = params.get('connect'), key = params.get('key');
  return url && key && SCRIPT_URL.test(url) ? { url, key } : null;
}

export const makeLink = ({ url, key }, base) => `${base}#connect=${encodeURIComponent(url)}&key=${encodeURIComponent(key)}`;

export class Sync {
  #running = null;
  #again = false;
  #timer;

  constructor(store, { onData, onStatus }) {
    Object.assign(this, { store, onData, onStatus });
  }

  // Waits a moment, so that several quick changes go in one request.
  soon() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.now(), 1000);
  }

  now() {
    if (this.#running) { this.#again = true; return this.#running; }
    this.#running = this.#run().finally(() => {
      this.#running = null;
      if (this.#again) { this.#again = false; this.soon(); }
    });
    return this.#running;
  }

  async #run() {
    const { link } = this.store;
    if (!link) return;
    this.onStatus('syncing');
    try {
      const { revs, items } = this.store.changes();
      // A plain text body avoids a CORS preflight, which Apps Script cannot answer.
      const res = await fetch(link.url, {
        method: 'POST', body: JSON.stringify({ key: link.key, changes: items }), signal: AbortSignal.timeout(40000),
      });
      const reply = await res.json();
      if (this.store.link?.url !== link.url) return; // disconnected meanwhile
      if (!reply.ok) { this.onStatus('refused', reply.error); return; }
      if (this.store.applyRemote(reply.items, revs, reply.version)) this.onData();
      this.onStatus(reply.calendar ? 'ok' : 'calendar');
    } catch (e) {
      console.warn('Sync failed', e);
      this.onStatus('offline');
    }
  }
}
