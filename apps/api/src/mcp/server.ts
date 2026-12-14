import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { canWrite } from "./scopes.ts";

export interface McpLedger {
  accounts(): Promise<unknown[]>;
}

export const writeTools = new Set(["spike_write"]);

const json = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
  structuredContent: value as Record<string, unknown>,
});

export const mcpServer = (ledger: McpLedger, scopes: readonly string[]) => {
  const server = new McpServer({ name: "finances", version: "0.0.0" });
  server.registerTool(
    "ping",
    {
      title: "Ping",
      description: "Checks the connection and returns how many accounts the ledger holds.",
      outputSchema: z.object({ accounts: z.number().int() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => json({ accounts: (await ledger.accounts()).length }),
  );
  if (!canWrite(scopes)) return server;
  server.registerTool(
    "spike_write",
    {
      title: "Spike write",
      description: "Placeholder write tool for the runtime spike. Changes nothing.",
      inputSchema: z.object({ note: z.string().max(40) }),
      outputSchema: z.object({ wrote: z.boolean() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (_args, ctx) => json({ wrote: canWrite(ctx.http?.authInfo?.scopes ?? []) }),
  );
  return server;
};
