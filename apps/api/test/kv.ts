interface Entry {
  value: string;
  expires?: number;
  metadata?: unknown;
}

export const testKV = (): KVNamespace => {
  const store = new Map<string, Entry>();
  const live = (key: string) => {
    const e = store.get(key);
    if (e?.expires && e.expires <= Date.now()) store.delete(key);
    return store.get(key);
  };
  const parse = (value: string, type: unknown) => {
    const t = typeof type === "string" ? type : (type as { type?: string } | undefined)?.type;
    return t === "json" ? JSON.parse(value) : value;
  };
  return {
    get: async (key: string, type?: unknown) => {
      const e = live(key);
      return e ? parse(e.value, type) : null;
    },
    getWithMetadata: async (key: string, type?: unknown) => {
      const e = live(key);
      return { value: e ? parse(e.value, type) : null, metadata: e?.metadata ?? null };
    },
    put: async (
      key: string,
      value: string,
      opts?: { expirationTtl?: number; expiration?: number; metadata?: unknown },
    ) => {
      const expires = opts?.expirationTtl
        ? Date.now() + opts.expirationTtl * 1000
        : opts?.expiration
          ? opts.expiration * 1000
          : undefined;
      store.set(key, { value, ...(expires && { expires }), metadata: opts?.metadata });
    },
    delete: async (key: string) => void store.delete(key),
    list: async (opts?: { prefix?: string }) => {
      const keys = [...store.keys()]
        .filter((k) => k.startsWith(opts?.prefix ?? "") && live(k))
        .sort()
        .map((name) => ({ name, metadata: store.get(name)?.metadata }));
      return { keys, list_complete: true, cacheStatus: null };
    },
  } as unknown as KVNamespace;
};
