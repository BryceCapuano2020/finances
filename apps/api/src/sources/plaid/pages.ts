import { type PlaidApi, PlaidError } from "./client.ts";
import type { PlaidTransaction } from "./map.ts";

const PAGE_SIZE = 500;
const ATTEMPTS = 3;
const MUTATED = "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION";

export interface SyncPage {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: { transaction_id: string }[];
  next_cursor: string;
  has_more: boolean;
}

export interface Changes {
  upserts: PlaidTransaction[];
  removed: string[];
  cursor: string;
}

export const mergePages = (pages: SyncPage[]): Omit<Changes, "cursor"> => {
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
    });
    pages.push(page);
    cursor = page.next_cursor;
    more = page.has_more;
  }
  return { ...mergePages(pages), cursor: cursor ?? "" };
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
