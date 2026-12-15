export const SESSION_KEY = "ingot-session";

type Store = Pick<Storage, "getItem" | "setItem">;

export const sessionIdIn = (
  storage: Store | null,
  newId: () => string = () => crypto.randomUUID(),
): string => {
  try {
    const saved = storage?.getItem(SESSION_KEY);
    if (saved) return saved;
  } catch {
    return newId();
  }
  const id = newId();
  try {
    storage?.setItem(SESSION_KEY, id);
  } catch {
    return id;
  }
  return id;
};

let memo: string | null = null;

export const sessionId = (): string => {
  memo ??= sessionIdIn(typeof sessionStorage === "undefined" ? null : sessionStorage);
  return memo;
};
