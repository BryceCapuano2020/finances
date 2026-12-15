import {
  type FocusEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePhone } from "../../hooks/usePhone.ts";

export interface TipSpot {
  merchant: string;
  top: number;
  left: number;
}

const OPEN_DELAY_MS = 300;

const spotFor = (target: EventTarget | null, selector: string): TipSpot | null => {
  if (!(target instanceof Element)) return null;
  const hit = target.closest(selector);
  const block = hit?.closest<HTMLElement>("[data-merchant]");
  const name = block?.querySelector(".merchant-name");
  if (!hit || !block || !name) return null;
  return {
    merchant: block.dataset.merchant ?? "",
    top: block.getBoundingClientRect().bottom + 4,
    left: name.getBoundingClientRect().left,
  };
};

export const useMerchantTip = () => {
  const phone = usePhone();
  const [spot, setSpot] = useState<TipSpot | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const shown = useRef(false);
  shown.current = spot !== null;

  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setSpot(null);
  }, []);

  const aim = useCallback(
    (next: TipSpot | null, delay: number) => {
      window.clearTimeout(timer.current);
      if (!next || phone) return close();
      if (delay === 0) return setSpot(next);
      timer.current = window.setTimeout(() => setSpot(next), delay);
    },
    [close, phone],
  );

  useEffect(() => {
    if (!spot) return;
    window.addEventListener("scroll", close, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", close, { capture: true });
  }, [spot, close]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    spot,
    handlers: {
      onPointerOver: (e: PointerEvent) =>
        aim(spotFor(e.target, ".merchant-stack"), shown.current ? 0 : OPEN_DELAY_MS),
      onPointerOut: (e: PointerEvent) => {
        if (!(e.relatedTarget instanceof Element) || !e.relatedTarget.closest(".merchant-stack"))
          close();
      },
      onFocus: (e: FocusEvent) => aim(spotFor(e.target, ".tx-main"), 0),
      onBlur: close,
    },
  };
};
