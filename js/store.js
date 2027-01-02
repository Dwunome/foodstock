// The stock on this phone. When it is shared, "dirty" holds the changes that the sheet does not have yet.
// Removed items are kept with deletedAt set until the sheet knows about them.
const KEY = 'foodstock.v1';

export class Store {
  onChange = () => {};

  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.reload();
  }

  reload() {
    const raw = this.storage.getItem(KEY);
    this.data = { items: [], products: {}, dirty: {}, rev: 0, link: null, ...(raw && JSON.parse(raw)) };
  }

  list() {
    return this.data.items
      .filter(i => !i.deletedAt)
      .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.name.localeCompare(b.name, 'sv'));
  }

  get link() { return this.data.link; }
  // An older script in the sheet keeps only one notice per item.
  get severalNotices() { return !this.link || this.data.version >= 2; }
  get lastNotify() { return this.data.lastNotify ?? null; }
  get(id) { return this.data.items.find(i => i.id === id); }
  product(barcode) { return Object.hasOwn(this.data.products, barcode) ? this.data.products[barcode] : undefined; }

  // Names used before, as suggestions.
  names() {
    const all = [...this.data.items, ...Object.values(this.data.products)].map(i => i.name);
    return [...new Set(all)].sort((a, b) => a.localeCompare(b, 'sv'));
  }

  // Adds the item, or replaces the one with the same id. Returns the id.
  save(item) {
    const saved = { deletedAt: null, ...item, id: item.id ?? crypto.randomUUID() };
    this.#commit(data => {
      const index = data.items.findIndex(i => i.id === saved.id);
      if (index >= 0) data.items[index] = saved;
      else data.items.push(saved);
      if (saved.barcode) data.products[saved.barcode] = product(saved);
      data.lastNotify = saved.notify ?? null;
    }, saved.id);
    return saved.id;
  }

  // Uses up one; the item is removed when the last one is used.
  useOne(id) {
    this.#update(id, item => { if (item.quantity > 1) item.quantity--; else item.deletedAt = new Date().toISOString(); });
  }

  remove(id) { this.#update(id, item => { item.deletedAt = new Date().toISOString(); }); }

  // Puts back an earlier copy, also when the sheet has already removed it.
  restore(item) {
    this.#commit(data => { data.items = [...data.items.filter(i => i.id !== item.id), item]; }, item.id);
  }

  // Everything on this phone is sent to the sheet at the first sync.
  connect(link) {
    this.#commit(data => {
      data.link = link;
      data.items = data.items.filter(i => !i.deletedAt);
      data.dirty = Object.fromEntries(data.items.map(i => [i.id, ++data.rev]));
    });
  }

  disconnect() { this.#commit(data => { data.link = null; data.dirty = {}; }); }

  get pending() { return Object.keys(this.data.dirty).length; }

  changes() {
    return { revs: { ...this.data.dirty }, items: this.data.items.filter(i => i.id in this.data.dirty) };
  }

  // Takes over the sheet's list, but keeps what was changed here after the changes were sent.
  // Returns true when something changed.
  applyRemote(items, sentRevs, version = 1) {
    const before = JSON.stringify(this.data);
    this.#commit(data => {
      data.version = version;
      for (const [id, rev] of Object.entries(sentRevs)) if (data.dirty[id] === rev) delete data.dirty[id];
      data.items = [...items.filter(i => !(i.id in data.dirty)), ...data.items.filter(i => i.id in data.dirty)];
      for (const i of items) if (i.barcode && !Object.hasOwn(data.products, i.barcode)) data.products[i.barcode] = product(i);
    });
    return JSON.stringify(this.data) !== before;
  }

  #update(id, change) {
    this.#commit(data => { const item = data.items.find(i => i.id === id); if (item) change(item); }, id);
  }

  // Memory changes only after the write succeeded, so the list never shows unsaved data.
  #commit(change, changedId) {
    this.reload(); // another tab may have written
    const next = structuredClone(this.data);
    change(next);
    if (changedId && next.link) next.dirty[changedId] = ++next.rev;
    this.storage.setItem(KEY, JSON.stringify(next));
    this.data = next;
    if (changedId) this.onChange();
  }
}

const product = ({ name, location, category, notify }) => ({ name, location, category, notify });
