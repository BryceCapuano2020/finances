import { postJson } from "../api.ts";
import type { LinkResult } from "./plaidLink.ts";

export const finishLink = async (result: LinkResult, itemId?: string): Promise<void> => {
  if (itemId) {
    await postJson(`/api/plaid/items/${itemId}/repaired`);
    return;
  }
  await postJson("/api/plaid/exchange", {
    public_token: result.publicToken,
    institution_name: result.institutionName,
    ...(result.institutionId ? { institution_id: result.institutionId } : {}),
  });
};

export const requestLinkToken = (itemId?: string, kind: "banking" | "investments" = "banking") =>
  postJson<{ linkToken: string }>("/api/plaid/link-token", itemId ? { itemId } : { kind });
