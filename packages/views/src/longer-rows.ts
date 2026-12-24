import { longerStart } from "@finances/core";
import { type Params, type Prepared, prepare } from "./context.ts";
import type { Longer } from "./hero.ts";

export const longerRows = (
  view: Prepared,
  params: Params,
  lacking: boolean,
  from = longerStart(view.today),
) => {
  const longer = params.longer as Longer;
  return {
    wanted: lacking ? { from } : null,
    loading: lacking && longer === undefined,
    failed: lacking && longer === "failed",
    view:
      lacking && typeof longer === "object"
        ? prepare({ snapshot: longer, today: view.today }, params)
        : view,
  };
};
