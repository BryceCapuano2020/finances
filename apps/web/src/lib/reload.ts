import { ApiError } from "../api.ts";

export const shouldReloadPage = (error: unknown, alreadyReloaded: boolean): boolean =>
  !alreadyReloaded &&
  ((error instanceof ApiError && error.status === 401) || error instanceof TypeError);

export const canReloadPage = (search: string): boolean => !new URLSearchParams(search).has("demo");
