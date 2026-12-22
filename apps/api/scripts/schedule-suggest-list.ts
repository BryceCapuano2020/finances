import { suggestListing } from "@finances/core";
import { ledgerReads } from "../src/db/ledger-read.ts";
import { loadExport, printed } from "./load-export.ts";

export const scheduleSuggestList = async (path: string, today: string): Promise<string> => {
  const snapshot = await ledgerReads(loadExport(path)).snapshot("0000-01-01", today);
  return suggestListing(snapshot, today);
};

await printed(import.meta.filename, scheduleSuggestList);
