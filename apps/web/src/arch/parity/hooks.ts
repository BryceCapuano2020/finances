import type { ReactElement, ReactNode } from "react";

type Slots = unknown[];
let slots: Slots = [];
let next = 0;

const slot = <T>(make: () => T): [Slots, number] => {
  const at = next++;
  if (!(at in slots)) slots[at] = make();
  return [slots, at];
};

export const hooks = {
  useState: <T>(initial: T | (() => T)) => {
    const [own, at] = slot(() =>
      typeof initial === "function" ? (initial as () => T)() : initial,
    );
    const set = (value: T | ((was: T) => T)) => {
      own[at] = typeof value === "function" ? (value as (was: T) => T)(own[at] as T) : value;
    };
    return [own[at] as T, set] as const;
  },
  useRef: <T>(current: T) => {
    const [own, at] = slot(() => ({ current }));
    return own[at] as { current: T };
  },
  useMemo: <T>(make: () => T) => make(),
  useCallback: <T>(fn: T) => fn,
  useEffect: () => {},
  useLayoutEffect: () => {},
  useId: () => "id",
};

export const mount = <P>(Component: (props: P) => ReactNode) => {
  const own: Slots = [];
  return (props: P): ReactNode => {
    slots = own;
    next = 0;
    return Component(props);
  };
};

export type Found = ReactElement<Record<string, any>>;

export const all = (tree: ReactNode, wanted: (node: Found) => boolean): Found[] => {
  if (Array.isArray(tree)) return tree.flatMap((child) => all(child, wanted));
  if (!tree || typeof tree !== "object" || !("props" in tree)) return [];
  const node = tree as Found;
  return [
    ...(wanted(node) ? [node] : []),
    ...all(node.props.aside, wanted),
    ...all(node.props.children, wanted),
  ];
};

export const one = (tree: ReactNode, wanted: (node: Found) => boolean): Found => {
  const [found] = all(tree, wanted);
  if (!found) throw new Error("not on screen");
  return found;
};
