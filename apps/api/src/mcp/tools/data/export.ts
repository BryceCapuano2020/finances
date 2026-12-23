import { AgentError, type JsonValue, arg as s } from "@finances/core";
import type { DataPort } from "../../contract.ts";
import { readTool, THIRD_PARTY_TEXT } from "../read/tool.ts";

const REPLY_CHARS = 70_000;
const TEXT_CHARS = 30_000;
const TEXT_ESCAPED_CHARS = 60_000;

const badCursor = () =>
  new AgentError({
    code: "invalid_input",
    message: "That cursor is not from this export",
    fix: "Pass next_cursor back with the same format, or leave it out to start",
  });

const tablePage = async (data: DataPort, cursor: string | undefined) => {
  const [name, rowid] = cursor?.split(":") ?? [data.tables[0], String(Number.MIN_SAFE_INTEGER)];
  const first = data.tables.indexOf(name ?? "");
  if (first < 0 || !/^-?\d+$/.test(rowid ?? "")) throw badCursor();
  const tables: Record<string, JsonValue[]> = {};
  let after = Number(rowid);
  let size = 0;
  for (const table of data.tables.slice(first)) {
    const rows: JsonValue[] = [];
    tables[table] = rows;
    size += table.length;
    let batch = await data.rows(table, after);
    while (batch.length) {
      for (const { page_at, ...row } of batch) {
        size += JSON.stringify(row).length + 1;
        if (size > REPLY_CHARS && Object.values(tables).some((held) => held.length))
          return { tables, next_cursor: `${table}:${after}` };
        rows.push(row as JsonValue);
        after = page_at;
      }
      batch = await data.rows(table, after);
    }
    after = Number.MIN_SAFE_INTEGER;
  }
  return { tables, next_cursor: null };
};

const digest = async (text: string) => {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash.slice(0, 8))].map((b) => b.toString(16).padStart(2, "0")).join("");
};

const splitsPair = (text: string, at: number) => /[\uD800-\uDBFF]/.test(text.charAt(at - 1));

const textEnd = (file: string, from: number) => {
  let size = TEXT_CHARS;
  while (JSON.stringify(file.slice(from, from + size)).length > TEXT_ESCAPED_CHARS) size >>= 1;
  const to = from + size;
  return splitsPair(file, to) ? to - 1 : to;
};

const textPage = async (data: DataPort, cursor: string | undefined) => {
  const [offset, hash] = cursor?.split("|") ?? ["0"];
  if (!/^\d+$/.test(offset ?? "") || (cursor && !hash)) throw badCursor();
  const file = await data.csv();
  const current = await digest(file);
  if (hash && hash !== current)
    throw new AgentError({
      code: "stale",
      message: "The data changed since the first page",
      fix: "Start again without a cursor",
    });
  const from = Number(offset);
  const to = textEnd(file, from);
  return { text: file.slice(from, to), next_cursor: to < file.length ? `${to}|${current}` : null };
};

export const exportData = readTool({
  name: "export_data",
  title: "Export data",
  description: `The app's data download, without assistant connections and usage. Rows come by table; call with next_cursor until it is null and join them. format csv gives the transactions file as text. A long export takes more than a minute, at 60 calls a minute. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    format: s.describe(s.opt(s.oneOf(["json", "csv"])), "Defaults to json"),
    cursor: s.opt(s.str()),
  }),
  output: s.obj({
    tables: s.opt(s.json()),
    text: s.opt(s.str()),
    next_cursor: s.nullable(s.str()),
  }),
  sizesItself: true,
  async run({ format = "json", cursor }, ctx) {
    if (ctx.connection.accountIds !== "all" || !ctx.data)
      throw new AgentError({
        code: "account_not_allowed",
        message: "An export holds every account",
        fix: "Use a connection that may read all accounts",
      });
    const page = format === "csv" ? textPage : tablePage;
    return page(ctx.data, cursor);
  },
});

export const DATA_TOOLS = [exportData] as const;
