import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useData } from "../data.tsx";
import { holdNote, type LinkPreview, type OtherBank } from "../lib/plaidReview.ts";

export const useHoldNote = (preview: LinkPreview | null, held: boolean) => {
  const { plaidItems } = useData();
  const [banks, setBanks] = useState<OtherBank[]>([]);

  useEffect(() => {
    if (!preview || !held) return;
    let current = true;
    const read = plaidItems.map(async (item): Promise<OtherBank> => {
      const unanswered =
        item.itemId !== preview.itemId &&
        (item.status === "preview" || item.status === "linking" || item.waiting);
      if (!unanswered) return item;
      const theirs = await getJson<LinkPreview>(
        `/api/plaid/items/${encodeURIComponent(item.itemId)}/preview`,
      ).catch(() => null);
      return { ...item, accounts: theirs?.accounts };
    });
    Promise.all(read).then((loaded) => current && setBanks(loaded));
    return () => {
      current = false;
    };
  }, [preview, held, plaidItems]);

  return preview && held ? holdNote(preview, banks) : null;
};
