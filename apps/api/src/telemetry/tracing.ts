import type { Context } from "hono";

interface Span {
  updateName(name: string): unknown;
  setAttribute?(key: string, value: string): unknown;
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

const annotate = (span: Span, attributes: Record<string, string>) => {
  try {
    for (const [key, value] of Object.entries(attributes)) span.setAttribute?.(key, value);
  } catch {
    return;
  }
};

export const inSpan = (
  c: Context,
  name: string,
  run: (rename: Rename) => Promise<void>,
  attributes: Record<string, string> = {},
) => {
  const tracing = tracingOf(c);
  return tracing
    ? tracing.enterSpan(name, (span) => {
        annotate(span, attributes);
        return run(renamer(span));
      })
    : run(() => undefined);
};
