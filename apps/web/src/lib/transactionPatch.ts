export interface TxDraft {
  categoryId: string | null;
  notes: string;
  reviewed: boolean;
}

export interface TxPatch {
  categoryId?: string;
  notes?: string;
  reviewed?: boolean;
}

export const buildPatch = (original: TxDraft, draft: TxDraft): TxPatch => ({
  ...(draft.categoryId &&
    draft.categoryId !== original.categoryId && { categoryId: draft.categoryId }),
  ...(draft.notes !== original.notes && { notes: draft.notes }),
  ...(draft.reviewed !== original.reviewed && { reviewed: draft.reviewed }),
});
