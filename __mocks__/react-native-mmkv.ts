const stores = new Map<string, Map<string, string | number | boolean | ArrayBuffer>>();

function getBucket(id: string) {
  let bucket = stores.get(id);
  if (!bucket) {
    bucket = new Map();
    stores.set(id, bucket);
  }
  return bucket;
}

export function createMMKV(config?: { id?: string }) {
  const id = config?.id ?? 'mmkv.default';
  const bucket = getBucket(id);
  const listeners = new Set<(key: string) => void>();

  const notify = (key: string) => {
    listeners.forEach((cb) => cb(key));
  };

  return {
    id,
    get length() {
      return bucket.size;
    },
    get size() {
      return bucket.size;
    },
    get byteSize() {
      return bucket.size;
    },
    isReadOnly: false,
    isEncrypted: false,
    set(key: string, value: boolean | string | number | ArrayBuffer) {
      if (!key) throw new Error('Key must not be empty');
      bucket.set(key, value);
      notify(key);
    },
    getBoolean(key: string) {
      const value = bucket.get(key);
      return typeof value === 'boolean' ? value : undefined;
    },
    getString(key: string) {
      const value = bucket.get(key);
      return typeof value === 'string' ? value : undefined;
    },
    getNumber(key: string) {
      const value = bucket.get(key);
      return typeof value === 'number' ? value : undefined;
    },
    getBuffer(key: string) {
      const value = bucket.get(key);
      return value instanceof ArrayBuffer ? value : undefined;
    },
    contains(key: string) {
      return bucket.has(key);
    },
    remove(key: string) {
      const removed = bucket.delete(key);
      if (removed) notify(key);
      return removed;
    },
    getAllKeys() {
      return Array.from(bucket.keys());
    },
    clearAll() {
      bucket.clear();
    },
    recrypt() {},
    encrypt() {},
    decrypt() {},
    trim() {},
    checkContentChanged() {},
    addOnValueChangedListener(onValueChanged: (key: string) => void) {
      listeners.add(onValueChanged);
      return {
        remove: () => {
          listeners.delete(onValueChanged);
        },
      };
    },
  };
}

export function existsMMKV(id: string) {
  return stores.has(id);
}

export function deleteMMKV(id: string) {
  return stores.delete(id);
}

export function __resetAllMMKVStores() {
  stores.clear();
}
