import { ApiError } from "../api.ts";

export const RELOAD_KEY = "finances-reloaded";

export const reloadOnce = (
  storage: Pick<Storage, "getItem" | "setItem">,
  reload: () => void,
): boolean => {
  if (storage.getItem(RELOAD_KEY) === "1") return false;
  storage.setItem(RELOAD_KEY, "1");
  reload();
  return true;
};

/** A reload while offline cannot fetch the new build and lands on the browser's error page. */
export const reloadOnceOnline = (
  online: boolean,
  storage: Pick<Storage, "getItem" | "setItem">,
  reload: () => void,
): boolean => online && reloadOnce(storage, reload);

export const shouldReloadPage = (error: unknown, alreadyReloaded: boolean): boolean =>
  !alreadyReloaded &&
  ((error instanceof ApiError && error.status === 401) || error instanceof TypeError);

export const canReloadPage = (search: string): boolean => !new URLSearchParams(search).has("demo");
