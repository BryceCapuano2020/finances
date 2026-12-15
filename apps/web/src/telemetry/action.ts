import type { ActionName } from "@finances/core";

export const action = (name: ActionName) => ({ "data-action": name }) as const;
