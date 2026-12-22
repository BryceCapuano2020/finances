import type { ConnectionCheck } from "@finances/core";
import type { ToolContext } from "../../contract.ts";

/** Each bank connection's last check and error. Empty where bank sync is not set up. */
export const bankChecks = async (ctx: ToolContext): Promise<ConnectionCheck[]> => {
  const listed = await ctx.plaid?.connections();
  return listed?.ok
    ? listed.value.map((c) => ({
        institutionName: c.institution,
        error: c.error,
        lastSyncedAt: c.last_checked,
      }))
    : [];
};
