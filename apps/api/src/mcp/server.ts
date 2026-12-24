import { McpServer } from "@modelcontextprotocol/server";
import { type ConnectionInfo, isWrite, type Outcome, type ToolDef } from "./contract.ts";
import type { LimitStore } from "./limits.ts";
import { JOB_PROMPTS, jobMessages } from "./prompts/index.ts";
import { ordered } from "./registry.ts";
import { type CallContext, runTool } from "./run.ts";
import {
  SHARED_ARGUMENTS,
  servedAnnotations,
  servedInput,
  servedOutput,
  standardSchema,
} from "./schema.ts";
import { READ, WRITE } from "./scopes.ts";
import { WRITE_RESULT, writeInput } from "./shapes.ts";

const SERVER_VERSION = "1.0.0";

export interface Prepared {
  context: CallContext;
  limits: LimitStore;
}

const visibleTools = (tools: readonly ToolDef[], connection: Pick<ConnectionInfo, "scopes">) =>
  ordered(tools).filter((t) => connection.scopes.includes(t.scope));

export const toolCounts = (tools: readonly ToolDef[]) => {
  const read = visibleTools(tools, { scopes: [READ] }).length;
  return { read, write: visibleTools(tools, { scopes: [READ, WRITE] }).length - read };
};

const respond = (outcome: Outcome<unknown>) => {
  const structured = outcome.ok ? outcome.value : { error: outcome.error };
  return {
    content: [{ type: "text" as const, text: JSON.stringify(structured) }],
    structuredContent: structured as Record<string, unknown>,
    ...(outcome.ok ? {} : { isError: true }),
  };
};

export type ToolObserver = (tool: string, ok: boolean, ms: number) => void;

export const mcpServer = (
  tools: readonly ToolDef[],
  connection: ConnectionInfo,
  prepare: (tool: ToolDef) => Promise<Prepared>,
  observe: ToolObserver = () => undefined,
) => {
  const server = new McpServer(
    { name: "ingot", version: SERVER_VERSION },
    { instructions: SHARED_ARGUMENTS },
  );
  for (const tool of visibleTools(tools, connection)) {
    const write = isWrite(tool);
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: standardSchema(write ? writeInput(tool.input) : tool.input, servedInput(tool)),
        outputSchema: standardSchema(write ? WRITE_RESULT : tool.output, servedOutput(tool)),
        annotations: servedAnnotations(tool.annotations),
      },
      async (args) => {
        const started = performance.now();
        const { context, limits } = await prepare(tool);
        const outcome = await runTool(tool, args, context, limits);
        observe(tool.name, outcome.ok, Math.round(performance.now() - started));
        return respond(outcome);
      },
    );
  }
  for (const job of JOB_PROMPTS)
    server.registerPrompt(job.name, { title: job.title, description: job.description }, () =>
      jobMessages(job),
    );
  return server;
};
