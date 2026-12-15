import type { PaybackLink, SavedFilter, Tag, TransactionQuery } from "@finances/core";
import { deleteJson, postJson, putJson } from "../api.ts";
import { useData } from "../data.tsx";

const localId = (prefix: string): string => `${prefix}-${Date.now()}`;

export const useEditors = () => {
  const { snapshot, demo, edit, editSnapshot, refresh } = useData();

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

  const createTag = async (name: string): Promise<Tag> => {
    const tag = demo ? { id: localId("tag"), name } : await postJson<Tag>("/api/tags", { name });
    await editSnapshot(
      (s) => ({ ...s, tags: [...(s.tags ?? []), tag] }),
      async () => {},
    );
    return tag;
  };

  const saveFilter = async (name: string, query: TransactionQuery): Promise<void> => {
    const saved = demo
      ? ({ id: localId("filter"), name, query } satisfies SavedFilter)
      : await postJson<SavedFilter>("/api/saved-filters", { name, query });
    await edit(
      (d) => ({ ...d, savedFilters: [...d.savedFilters, saved] }),
      async () => {},
    );
    if (!demo) await refresh();
  };

  return { setPayback, replacePayback, removePayback, setTags, createTag, saveFilter };
};
