import { type ComponentType, use } from "react";
import { reloadForNewBuild } from "../lib/reload.ts";

export interface LazyPart<P> {
  loaded: ComponentType<P> | null;
  preload: () => Promise<ComponentType<P>>;
  open: () => Promise<ComponentType<P>>;
}

export const RETRY_AFTER_MS = 1000;

export const loadFailures = new WeakSet<object>();

export const lazyPart = <P extends object>(load: () => Promise<ComponentType<P>>): LazyPart<P> => {
  let loading: Promise<ComponentType<P>> | null = null;
  let opened: { of: Promise<ComponentType<P>>; then: Promise<ComponentType<P>> } | null = null;
  const part: LazyPart<P> = {
    loaded: null,
    preload: () => {
      loading ??= load().then(
        (component) => {
          part.loaded = component;
          return component;
        },
        (error: unknown) => {
          setTimeout(() => {
            loading = null;
          }, RETRY_AFTER_MS);
          throw error;
        },
      );
      return loading;
    },
    open: () => {
      const of = part.preload();
      if (opened?.of !== of) {
        const then = of.catch((error: unknown) => {
          loadFailures.add(error as object);
          reloadForNewBuild();
          throw error;
        });
        opened = { of, then };
      }
      return opened.then;
    },
  };
  return part;
};

export const Lazy = <P extends object>({ part, props }: { part: LazyPart<P>; props: P }) => {
  const Loaded = part.loaded ?? use(part.open());
  return <Loaded {...props} />;
};
