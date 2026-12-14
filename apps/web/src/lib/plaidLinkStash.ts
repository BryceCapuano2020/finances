const KEY = "ingot-plaid-link";

export interface PendingLink {
  token: string;
  itemId?: string;
}

export const stashLink = (store: Pick<Storage, "setItem">, link: PendingLink): void =>
  store.setItem(KEY, JSON.stringify(link));

export const readLink = (store: Pick<Storage, "getItem">): PendingLink | null => {
  try {
    const raw = store.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<PendingLink>) : null;
    if (!parsed || typeof parsed.token !== "string") return null;
    return parsed.itemId ? { token: parsed.token, itemId: parsed.itemId } : { token: parsed.token };
  } catch {
    return null;
  }
};

export const clearLink = (store: Pick<Storage, "removeItem">): void => store.removeItem(KEY);

export const isOauthReturn = (pathname: string): boolean => /^\/connect\/oauth\/?$/.test(pathname);
