import { ApiError } from "../api.ts";

export const RELOAD_KEY = "finances-reloaded";

/**
 * Whether a navigation away has started. It aborts downloads and reads, which WebKit reports as
 * failures, and a reload answering them would cancel that navigation. Input or a `pageshow` means
 * the page stayed after all.
 */
export const watchLeaving = (page: EventTarget): (() => boolean) => {
  let leaving = false;
  // Captured, because the key gate and open layers stop keys before they bubble.
  for (const type of ["beforeunload", "pageshow", "pointerdown", "keydown"])
    page.addEventListener(type, (e) => (leaving = e.type === "beforeunload"), true);
  return () => leaving;
};

export const isLeaving = typeof window === "undefined" ? () => false : watchLeaving(window);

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

export const reloadForNewBuild = (): void => {
  if (isLeaving()) return;
  const reload = () =>
    reloadOnceOnline(navigator.onLine, sessionStorage, () => window.location.reload());
  if (!reload()) window.addEventListener("online", reload, { once: true });
};

export const shouldReloadPage = (error: unknown, alreadyReloaded: boolean): boolean =>
  !alreadyReloaded &&
  ((error instanceof ApiError && error.status === 401) || error instanceof TypeError);

export const canReloadPage = (search: string): boolean => !new URLSearchParams(search).has("demo");
