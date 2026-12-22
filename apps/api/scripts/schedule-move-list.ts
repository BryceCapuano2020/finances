import { moveListing, scheduleMove } from "@finances/core";
import { ledgerReads } from "../src/db/ledger-read.ts";
import { carrySources } from "../src/db/ledger-schedule-carry.ts";
import { loadExport, printed } from "./load-export.ts";

export const scheduleMoveList = async (path: string, today: string): Promise<string> => {
  const db = loadExport(path);
  const sources = await carrySources(db, ledgerReads(db), today);
  return moveListing(scheduleMove({ ...sources, carried: null }).lines);
};

await printed(import.meta.filename, scheduleMoveList);
