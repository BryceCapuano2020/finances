import type { JsonValue } from "../changes/types.ts";

export type AgentErrorCode =
  | "invalid_input"
  | "not_found"
  | "ambiguous_name"
  | "too_many_rows"
  | "account_not_allowed"
  | "stale";

export interface AgentErrorBody {
  code: AgentErrorCode;
  message: string;
  fix: string;
  example?: JsonValue;
  closest?: string[];
  candidates?: { id: string; name: string }[];
}

export class AgentError extends Error {
  readonly body: AgentErrorBody;
  constructor(body: AgentErrorBody) {
    super(body.message);
    this.body = body;
  }
}

export const invalidInput = (message: string, fix: string, example?: JsonValue): AgentError =>
  new AgentError({
    code: "invalid_input",
    message,
    fix,
    ...(example === undefined ? {} : { example }),
  });
