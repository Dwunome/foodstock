// The app only talks to this class, so Google Sheets sync can be added here later.
// Removed items are kept with deletedAt set, so a removal can be synced as well.
const KEY = 'foodstock.v1';

export class Store {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.reload();
  }

  reload() {
    const raw = this.storage.getItem(KEY);
    this.data = raw ? JSON.parse(raw) : { items: [], products: {} };
  }

  list() {
    return this.data.items
      .filter(i => !i.deletedAt)
      .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.name.localeCompare(b.name, 'sv'));
  }

  get(id) { return this.data.items.find(i => i.id === id); }
  product(barcode) { return Object.hasOwn(this.data.products, barcode) ? this.data.products[barcode] : undefined; }

  save(item) {
    this.#commit(data => {
      const now = new Date().toISOString();
      const old = data.items.find(i => i.id === item.id);
      if (old) Object.assign(old, item, { updatedAt: now });
      else data.items.push({ deletedAt: null, ...item, id: crypto.randomUUID(), createdAt: now, updatedAt: now });
      if (item.barcode) {
        const { name, location, category } = item;
        data.products[item.barcode] = { name, location, category };
      }
    });
  }

  // Uses up one; the item is removed when the last one is used.
  useOne(id) {
    const item = this.get(id);
    this.update(id, item.quantity > 1 ? { quantity: item.quantity - 1 } : { deletedAt: new Date().toISOString() });
  }

  remove(id) { this.update(id, { deletedAt: new Date().toISOString() }); }

  update(id, changes) {
    this.#commit(data => Object.assign(data.items.find(i => i.id === id), changes, { updatedAt: new Date().toISOString() }));
  }

  // Memory changes only after the write succeeded, so the list never shows unsaved data.
  #commit(change) {
    this.reload(); // another tab may have written
    const next = structuredClone(this.data);
    change(next);
    this.storage.setItem(KEY, JSON.stringify(next));
    this.data = next;
  }
}
