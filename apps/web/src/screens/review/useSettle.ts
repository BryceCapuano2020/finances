import { type RefObject, useEffect, useRef } from "react";

// One click is one action. After a click moves Review to another card, clicks on the card's
// actions wait until that card has finished entering. Settled is read from the card's own
// animations, so it follows the motion setting and the machine's load, not a guessed delay.
export const useSettle = (stage: RefObject<HTMLElement | null>, cardId: string | undefined) => {
  const acted = useRef<string | undefined>(undefined);
  const settling = useRef(false);
  useEffect(() => {
    if (acted.current === undefined || acted.current === cardId) return;
    const card = stage.current?.querySelector<HTMLElement>(".rv-card:not(.leaving)");
    const running = card?.getAnimations?.() ?? [];
    if (running.length === 0) {
      acted.current = undefined;
      return;
    }
    settling.current = true;
    let current = true;
    Promise.allSettled(running.map((a) => a.finished)).then(() => {
      if (!current) return;
      settling.current = false;
      acted.current = undefined;
    });
    return () => {
      current = false;
      settling.current = false;
    };
  }, [stage, cardId]);
  return {
    // A click on the card `id` was just acted on.
    acted: (id: string | undefined) => {
      acted.current = id;
    },
    // True while the card a click brought in is still entering.
    busy: () => settling.current,
  };
};
