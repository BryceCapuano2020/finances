import { formatDollars, monthOf, planView } from "@finances/core";
import { moneyOptions, presented, type View } from "./context.ts";
import { period } from "./period.ts";
import { categoryRef } from "./rows.ts";

export const budget: View = (context, params) => {
  const snapshot = presented(context);
  const options = moneyOptions(context);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const { sections } = planView(snapshot, monthOf(period(params).start), {
    today: context.today,
    whole: !options.cents,
  });
  return {
    sections: sections.map(({ key, label, rows }) => ({
      key,
      label,
      rows: rows.map((r) => {
        const category = categoryRef(categories.get(r.id));
        const planned = category || r.planCents !== 0;
        return {
          id: r.id,
          name: r.name,
          planned: planned ? formatDollars(r.planCents, options) : null,
          category,
        };
      }),
    })),
  };
};
