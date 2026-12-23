import { tablePages } from "./read.ts";
import { userTables } from "./registry.ts";

async function* jsonChunks(db: D1Database, exportedAt: string) {
  const head = JSON.stringify({ format: "ingot-export", version: 1, exportedAt });
  yield `${head.slice(0, -1)},"tables":{`;
  let tableBreak = "";
  for (const table of userTables()) {
    yield `${tableBreak}${JSON.stringify(table.name)}:[`;
    tableBreak = ",";
    let rowBreak = "";
    for await (const rows of tablePages(db, table)) {
      yield rowBreak + rows.map((r) => JSON.stringify(r)).join(",");
      rowBreak = ",";
    }
    yield "]";
  }
  yield "}}";
}

export const jsonExport = (db: D1Database, exportedAt: string): ReadableStream<Uint8Array> => {
  const chunks = jsonChunks(db, exportedAt);
  const encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
};
