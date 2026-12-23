import { ApiError, postJson } from "../api.ts";
import type { LinkResult } from "./plaidLink.ts";

export const finishLink = async (
  result: LinkResult,
  itemId?: string,
  addAccounts = false,
): Promise<void> => {
  if (itemId) {
    const path = `/api/plaid/items/${itemId}/repaired`;
    await (addAccounts ? postJson(path, { addedAccounts: true }) : postJson(path));
    return;
  }
  await postJson("/api/plaid/exchange", {
    public_token: result.publicToken,
    institution_name: result.institutionName,
    ...(result.institutionId ? { institution_id: result.institutionId } : {}),
  });
};

export const LINK_START_FAILED = "Plaid couldn't start. Try again in a minute.";

export const requestLinkToken = (
  itemId?: string,
  kind: "banking" | "investments" = "banking",
  addAccounts = false,
) => {
  const body = itemId ? { itemId, ...(addAccounts ? { addAccounts } : {}) } : { kind };
  return postJson<{ linkToken: string }>("/api/plaid/link-token", body).catch((e) => {
    throw e instanceof ApiError && e.status === 502
      ? new ApiError(e.status, LINK_START_FAILED, e.detail ?? e.message)
      : e;
  });
};
