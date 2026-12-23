import { getJson } from "../api.ts";

const CHECK_MS = 5_000;
const MAX_MISSES = 3;
const TEXT_FIELDS =
  "textarea, [contenteditable='true'], input:not([type=checkbox], [type=radio], [type=button], [type=submit])";

const pause = () => new Promise((resolve) => setTimeout(resolve, CHECK_MS));

const bankStillSyncing = async () =>
  (await getJson<{ syncing?: boolean }>("/api/plaid/items")).syncing === true;

export const untilFinished = async (stillRunning = bankStillSyncing): Promise<void> => {
  let misses = 0;
  let running = true;
  while (running) {
    await pause();
    try {
      running = await stillRunning();
      misses = 0;
    } catch (error) {
      misses += 1;
      if (misses === MAX_MISSES) throw error;
    }
  }
  await pause();
};

const typing = () => !!document.activeElement?.matches(TEXT_FIELDS);

const untilNotTyping = (): Promise<void> =>
  new Promise((resolve) => {
    const removed = new MutationObserver(() => check());
    const later = () => setTimeout(check);
    const check = () => {
      if (typing()) return;
      removed.disconnect();
      document.removeEventListener("focusout", later);
      resolve();
    };
    removed.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("focusout", later);
    check();
  });

export const takeInRows = async (
  read: () => Promise<unknown>,
  due: { current: boolean },
): Promise<void> => {
  await untilNotTyping();
  due.current = true;
  do await read();
  while (due.current);
};
