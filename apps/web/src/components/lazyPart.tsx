import { type ComponentType, use } from "react";

export interface LazyPart<P> {
  loaded: ComponentType<P> | null;
  preload: () => Promise<ComponentType<P>>;
}

export const lazyPart = <P extends object>(load: () => Promise<ComponentType<P>>): LazyPart<P> => {
  let loading: Promise<ComponentType<P>> | null = null;
  const part: LazyPart<P> = {
    loaded: null,
    preload: () => {
      loading ??= load().then(
        (component) => {
          part.loaded = component;
          return component;
        },
        (error: unknown) => {
          loading = null;
          throw error;
        },
      );
      return loading;
    },
  };
  return part;
};

export const Lazy = <P extends object>({ part, props }: { part: LazyPart<P>; props: P }) => {
  const Loaded = part.loaded ?? use(part.preload());
  return <Loaded {...props} />;
};
