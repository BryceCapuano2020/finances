import type { Context } from "hono";

interface Span {
  updateName(name: string): unknown;
}

interface Tracing {
  enterSpan<T>(name: string, run: (span: Span) => T): T;
}

type Rename = (name: string) => void;

const tracingOf = (c: Context): Tracing | undefined => {
  try {
    return (c.executionCtx as { tracing?: Tracing }).tracing;
  } catch {
    return undefined;
  }
};

const renamer =
  (span: Span): Rename =>
  (name) => {
    try {
      span.updateName(name);
    } catch {
      return;
    }
  };

export const inSpan = (c: Context, name: string, run: (rename: Rename) => Promise<void>) => {
  const tracing = tracingOf(c);
  return tracing ? tracing.enterSpan(name, (span) => run(renamer(span))) : run(() => undefined);
};
