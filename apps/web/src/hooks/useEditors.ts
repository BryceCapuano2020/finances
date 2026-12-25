import {
  billAmountEdit,
  billMarks,
  type Transaction as CoreTransaction,
  changePlanLines,
  editMovesOlderTotals,
  type IsoMonth,
  monthOf,
  type PaybackLink,
  type SavedFilter,
  type Tag,
  type TransactionQuery,
  withEntries,
} from "@finances/core";
import { deleteJson, getJson, patchJson, postJson, putJson } from "../api.ts";
import { useData } from "../data.tsx";
import { coreSnapshot, coreTransaction, type Transaction } from "../lib/merchant.ts";
import { type LinesEdit, renameRows, sameMerchantIds, withLines } from "../lib/transactionPatch.ts";

const PAGE = 500;

// Tag creations in flight by lower-cased name, so a repeat reuses the first.
const pendingTags = new Map<string, Promise<Tag>>();

// Kept totals of older months say what bills took, so a changed bill needs them read again.
const rereadOlder = (s: { older?: unknown }): boolean => !!s.older;

const localId = (prefix: string): string => `${prefix}-${Date.now()}`;

export const useEditors = () => {
  const { snapshot, demo, today, edit, editSnapshot, refresh } = useData();

  const merchantIds = async (merchant: string, exceptId: string) => {
    const q = new URLSearchParams({ text: merchant, from: "2000-01-01", to: today });
    const found = new Map<string, Transaction>();
    for (let offset = 0; ; offset += PAGE) {
      const page = await getJson<Transaction[]>(
        `/api/transactions?${q}&limit=${PAGE}&offset=${offset}`,
      );
      const fresh = page.filter((t) => !found.has(t.id));
      for (const t of fresh) found.set(t.id, t);
      if (page.length < PAGE || !fresh.length) break;
    }
    return sameMerchantIds([...found.values()], merchant, exceptId);
  };

  const renameMerchant = async (from: string, to: string, exceptId: string) => {
    const local = sameMerchantIds(snapshot.transactions, from, exceptId);
    let changeId: string | null = null;
    await editSnapshot(
      (s) => renameRows(s, local, to),
      async () => {
        const ids = await merchantIds(from, exceptId);
        if (!ids.length) return;
        const sent = await patchJson<{ changeId: string | null }>("/api/transactions", {
          ids,
          set: { merchant: to },
        });
        changeId = sent.changeId;
      },
    );
    return () =>
      editSnapshot(
        (s) => renameRows(s, local, from),
        () => (changeId ? postJson(`/api/changes/${changeId}/undo`) : Promise.resolve()),
      );
  };

  const editLines = (id: string, change: LinesEdit) =>
    editSnapshot(
      (s) => ({
        ...s,
        transactions: s.transactions.map((t) => (t.id === id ? withLines(t, change) : t)),
      }),
      () => putJson(`/api/transactions/${id}/split`, change),
      (s) => editMovesOlderTotals(s, id),
    );

  const setRecurring = (entryId: string, on: boolean) =>
    editSnapshot(
      (s) => withEntries(s, billMarks(coreSnapshot(s).schedule ?? [], { billId: entryId }, on)),
      () =>
        postJson("/api/schedule/decide", {
          decisions: [{ id: entryId, decision: on ? "confirm" : "dismiss" }],
        }),
      rereadOlder,
    );

  const setBill = (target: { charge?: CoreTransaction; billId?: string }, isBill: boolean) =>
    editSnapshot(
      (s) => withEntries(s, billMarks(coreSnapshot(s).schedule ?? [], target, isBill)),
      () =>
        postJson("/api/recurring/bills", {
          ...(target.charge ? { transactionId: target.charge.id } : {}),
          ...(target.billId ? { billId: target.billId } : {}),
          isBill,
        }),
      rereadOlder,
    );

  const setBillAmount = (entryId: string, cents: number, month: IsoMonth) =>
    editSnapshot(
      (s) => {
        const edit = billAmountEdit(coreSnapshot(s), entryId, cents, month, today);
        if (!edit) return s;
        return {
          ...withEntries(s, [edit.entry]),
          budget: changePlanLines(s.budget, edit.lines, monthOf(today)),
        };
      },
      () => {
        const entry = coreSnapshot(snapshot).schedule?.find((e) => e.id === entryId);
        const sign = Math.sign(entry?.amountCents ?? -1);
        return patchJson(`/api/schedule/${encodeURIComponent(entryId)}`, {
          amountCents: sign * Math.abs(cents),
          planMonth: month,
        });
      },
      rereadOlder,
    );

  const addBill = (tx: Transaction) => setBill({ charge: coreTransaction(tx) }, true);

  const replacePayback = async (paybackId: string, chargeId: string | null) => {
    const existing = (snapshot.paybackLinks ?? []).find((l) => l.paybackId === paybackId);
    const created =
      chargeId === null
        ? null
        : demo
          ? ({ id: localId("link"), chargeId, paybackId, confirmed: true } satisfies PaybackLink)
          : await postJson<PaybackLink>("/api/payback-links", { chargeId, paybackId });
    await editSnapshot(
      (s) => ({
        ...s,
        paybackLinks: [
          ...(s.paybackLinks ?? []).filter((l) => l.paybackId !== paybackId),
          ...(created ? [created] : []),
        ],
      }),
      () =>
        existing && !created ? deleteJson(`/api/payback-links/${existing.id}`) : Promise.resolve(),
    );
    return created;
  };

  const setPayback = async (paybackId: string, chargeId: string | null): Promise<void> => {
    await replacePayback(paybackId, chargeId);
  };

  const removePayback = (link: PaybackLink) =>
    editSnapshot(
      (s) => ({ ...s, paybackLinks: (s.paybackLinks ?? []).filter((l) => l.id !== link.id) }),
      () => (demo ? Promise.resolve() : deleteJson(`/api/payback-links/${link.id}`)),
    );

  const setTags = (transactionId: string, tagIds: string[]) =>
    editSnapshot(
      (s) => ({
        ...s,
        transactions: s.transactions.map((t) => (t.id === transactionId ? { ...t, tagIds } : t)),
      }),
      () => putJson(`/api/transactions/${transactionId}/tags`, { tagIds }),
    );

  const createTag = (name: string): Promise<Tag> => {
    const key = name.toLowerCase();
    const pending = pendingTags.get(key);
    if (pending) return pending;
    const made = makeTag(name).finally(() => pendingTags.delete(key));
    pendingTags.set(key, made);
    return made;
  };
  const makeTag = async (name: string): Promise<Tag> => {
    const tag = demo ? { id: localId("tag"), name } : await postJson<Tag>("/api/tags", { name });
    await editSnapshot(
      (s) => ({ ...s, tags: [...(s.tags ?? []), tag] }),
      async () => {},
    );
    return tag;
  };

  const saveFilter = async (name: string, query: TransactionQuery, at?: number): Promise<void> => {
    const saved = demo
      ? ({ id: localId("filter"), name, query } satisfies SavedFilter)
      : await postJson<SavedFilter>("/api/saved-filters", { name, query });
    await edit(
      (d) => ({
        ...d,
        savedFilters: d.savedFilters.toSpliced(at ?? d.savedFilters.length, 0, saved),
      }),
      async () => {},
    );
    if (!demo) await refresh();
  };

  const deleteFilter = (id: string): Promise<void> =>
    edit(
      (d) => ({ ...d, savedFilters: d.savedFilters.filter((f) => f.id !== id) }),
      () => deleteJson(`/api/saved-filters/${id}`),
    );

  return {
    setPayback,
    replacePayback,
    removePayback,
    setTags,
    createTag,
    saveFilter,
    deleteFilter,
    renameMerchant,
    setRecurring,
    addBill,
    setBill,
    setBillAmount,
    editLines,
  };
};
