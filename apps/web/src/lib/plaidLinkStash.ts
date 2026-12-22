const KEY = "ingot-plaid-link";

export interface PendingLink {
  token: string;
  itemId?: string;
  addAccounts?: boolean;
}

export const stashLink = (store: Pick<Storage, "setItem">, link: PendingLink): void =>
  store.setItem(KEY, JSON.stringify(link));

export const readLink = (store: Pick<Storage, "getItem">): PendingLink | null => {
  try {
    const raw = store.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<PendingLink>) : null;
    if (!parsed || typeof parsed.token !== "string") return null;
    if (!parsed.itemId) return { token: parsed.token };
    const link = { token: parsed.token, itemId: parsed.itemId };
    return parsed.addAccounts ? { ...link, addAccounts: true } : link;
  } catch {
    return null;
  }
};

export const clearLink = (store: Pick<Storage, "removeItem">): void => store.removeItem(KEY);

export const isOauthReturn = (pathname: string): boolean => /^\/connect\/oauth\/?$/.test(pathname);
