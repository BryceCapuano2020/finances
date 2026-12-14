import { cloneElement, type ReactElement, type Ref, useLayoutEffect, useRef } from "react";

export const StagedSlot = ({
  staged,
  holdSpace,
  children,
}: {
  staged: boolean;
  holdSpace: boolean;
  children: ReactElement<{ ref?: Ref<HTMLElement> }>;
}) => {
  const ref = useRef<HTMLElement>(null);
  const height = useRef(0);
  useLayoutEffect(() => {
    if (!staged && ref.current) height.current = ref.current.getBoundingClientRect().height;
  });
  if (!staged) return cloneElement(children, { ref });
  return holdSpace ? <div aria-hidden="true" style={{ height: height.current }} /> : null;
};
