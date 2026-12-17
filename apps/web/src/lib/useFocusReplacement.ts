import { useRef } from "react";

/**
 * A button that turns into a chip when pressed unmounts while focused, so focus
 * falls to the page body. Call `arm(key)` in the press handler and pass
 * `ref(key)` plus tabIndex -1 to the chip: only a chip made by that press takes focus.
 */
export const useFocusReplacement = <K = true>() => {
  const armed = useRef<K | null>(null);
  return {
    arm: (key: K) => {
      armed.current = key;
    },
    ref: (key: K) => (el: HTMLElement | null) => {
      if (el && armed.current === key) {
        armed.current = null;
        el.focus();
      }
    },
  };
};
