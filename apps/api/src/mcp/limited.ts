import type { Rule, SavedFilter } from "@finances/core";
import type { ToolContext, ToolError } from "./contract.ts";

type Refusal = Pick<ToolError, "code" | "message" | "fix">;

const refusal = (message: string, fix: string): Refusal => ({
  code: "account_not_allowed",
  message,
  fix,
});

export const limited = (ctx: ToolContext) => ctx.connection.accountIds !== "all";

export const reachesOutside = (ctx: ToolContext, accountIds: readonly string[] | undefined) =>
  !!accountIds?.some((id) => !ctx.allows(id));

/** Whether a rule with this account list can only ever touch accounts the connection has. */
export const staysInside = (ctx: ToolContext, accountIds: readonly string[] | undefined) =>
  !limited(ctx) || (!!accountIds?.length && !reachesOutside(ctx, accountIds));

export const visibleRules = (ctx: ToolContext, rules: readonly Rule[]): Rule[] =>
  rules.flatMap((rule) => {
    const held = rule.criteria.accountIds;
    if (!held?.length) return [rule];
    const accountIds = held.filter(ctx.allows);
    return accountIds.length ? [{ ...rule, criteria: { ...rule.criteria, accountIds } }] : [];
  });

export const visibleFilters = (ctx: ToolContext, filters: readonly SavedFilter[]): SavedFilter[] =>
  filters.flatMap((filter) => {
    const { accountIds: held, exceptAccountIds: excepted } = filter.query;
    const accountIds = held?.filter(ctx.allows);
    if (held?.length && !accountIds?.length) return [];
    const query = {
      ...filter.query,
      ...(accountIds ? { accountIds } : {}),
      ...(excepted ? { exceptAccountIds: excepted.filter(ctx.allows) } : {}),
    };
    return [{ ...filter, query }];
  });

export const HOUSEHOLD_RULE = refusal(
  "This would change a rule or filter that reaches accounts outside this connection",
  "Give a rule criteria.account_ids from list_accounts and no position, or edit one limited to them",
);

export const HOUSEHOLD_WIDE = refusal(
  "This changes every account, so it needs a connection with all accounts",
  "Ask the owner to do it in the app, or connect with all accounts",
);

export const tiedOutside = async (ctx: ToolContext, ids: readonly string[]) => {
  if (!limited(ctx)) return false;
  const read = (id: string) => ctx.ledger.transactionById(id);
  const mine = (await Promise.all(ids.map(read))).flatMap((t) => (t ? [t.id] : []));
  const copies = await ctx.ledger.waitingCopiesOf(mine);
  const others = await ctx.ledger.linkedTo([...mine, ...copies.map((c) => c.from)]);
  return (await Promise.all(others.map(read))).some((t) => !t);
};

export const TIED_OUTSIDE = refusal(
  "One of these rows is tied to something this connection cannot change",
  "Ask the owner to do it in the app, or leave that row out",
);
