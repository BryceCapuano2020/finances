import { type PlaidApi, PlaidError } from "./client.ts";
import type { PlaidTransaction } from "./map.ts";

const PAGE_SIZE = 500;
const ATTEMPTS = 3;
const MAX_PAGES = 200;
const MUTATED = "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION";

export interface SyncPage {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: { transaction_id: string }[];
  next_cursor: string;
  has_more: boolean;
  transactions_update_status?: string;
}

export interface Changes {
  upserts: PlaidTransaction[];
  added: string[];
  removed: string[];
  cursor: string;
  historyReady: boolean;
}

const LOADING = new Set(["NOT_READY", "INITIAL_UPDATE_COMPLETE"]);

const mergePages = (pages: SyncPage[]): Pick<Changes, "upserts" | "removed"> => {
  const upserts = new Map<string, PlaidTransaction>();
  const removed = new Set<string>();
  for (const page of pages) {
    for (const t of [...page.added, ...page.modified]) {
      upserts.set(t.transaction_id, t);
      removed.delete(t.transaction_id);
    }
    for (const { transaction_id: id } of page.removed) {
      upserts.delete(id);
      removed.add(id);
    }
  }
  return { upserts: [...upserts.values()], removed: [...removed] };
};

const fetchPages = async (api: PlaidApi, accessToken: string, start: string | null) => {
  const pages: SyncPage[] = [];
  let cursor = start;
  for (let more = true; more; ) {
    const page = await api<SyncPage>("/transactions/sync", {
      access_token: accessToken,
      ...(cursor && { cursor }),
      count: PAGE_SIZE,
      options: { include_original_description: true },
    });
    pages.push(page);
    if (page.has_more && page.next_cursor === cursor)
      throw new PlaidError("SYNC_CURSOR_STUCK", "Plaid returned the same cursor again", 502);
    if (page.has_more && pages.length >= MAX_PAGES)
      throw new PlaidError("SYNC_TOO_MANY_PAGES", `More than ${MAX_PAGES} pages of changes`, 502);
    cursor = page.next_cursor;
    more = page.has_more;
  }
  const status = pages.at(-1)?.transactions_update_status ?? "";
  const added = pages.flatMap((p) => p.added.map((t) => t.transaction_id));
  return { ...mergePages(pages), added, cursor: cursor ?? "", historyReady: !LOADING.has(status) };
};

export const historyDone = async (api: PlaidApi, accessToken: string) => {
  const page = await api<SyncPage>("/transactions/sync", { access_token: accessToken, count: 1 });
  return !LOADING.has(page.transactions_update_status ?? "");
};

export const fetchChanges = async (
  api: PlaidApi,
  accessToken: string,
  cursor: string | null,
): Promise<Changes> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchPages(api, accessToken, cursor);
    } catch (e) {
      if (!(e instanceof PlaidError && e.code === MUTATED) || attempt >= ATTEMPTS) throw e;
    }
  }
};
