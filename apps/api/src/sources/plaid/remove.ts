import { type PlaidApi, PlaidError } from "./client.ts";

export const removeAtPlaid = (api: PlaidApi, accessToken: string) =>
  api("/item/remove", { access_token: accessToken }).catch((e: unknown) => {
    if (!(e instanceof PlaidError && e.code === "ITEM_NOT_FOUND")) throw e;
  });
