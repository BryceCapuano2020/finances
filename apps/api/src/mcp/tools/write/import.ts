import { freshRows, importStatement, importStatementArgs, todayIso } from "@finances/core";
import { ok } from "../../contract.ts";
import { commandTool } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { accountsOf, reference, resolveOne } from "./refs.ts";

type ImportInput = Parameters<typeof importStatement.plan>[1];
type ImportArgs = Omit<
  ImportInput,
  "import_id" | "existing" | "removed" | "newest_statement_end" | "typed_balance_date"
>;

export const importStatementTool = commandTool<ImportArgs, ImportInput>({
  name: "import_statement",
  title: "Import statement",
  description:
    "Adds a statement's rows and closing balance to a manual or Monarch-imported account. The newest statement sets the account balance. Refuses when opening plus rows differs from closing. Skips rows held.",
  input: importStatementArgs,
  command: importStatement,
  async prepare(args, ctx) {
    const account = resolveOne(accountsOf(await reference(ctx)), args.account, "account");
    if (!account.ok) return account;
    const typedAt = await ctx.ledger.balanceTypedAt(account.value);
    return ok({
      ...args,
      account: account.value,
      import_id: `import:${crypto.randomUUID()}`,
      existing: await ctx.ledger.statementRows(account.value, args.start, args.end),
      removed: await ctx.ledger.removedRows(account.value, args.start, args.end),
      newest_statement_end: await ctx.ledger.newestStatementEnd(account.value),
      typed_balance_date: typedAt && todayIso(new Date(typedAt), ctx.timeZone),
    });
  },
  summary: (_, __, input) => {
    const added = freshRows(input.rows, input.existing, input.removed).length;
    const removed = freshRows(input.rows, input.existing).length - added;
    const held = input.rows.length - added - removed;
    const earlier = removed ? `${counted(removed, "row")} removed earlier` : "";
    if (!added && !held && removed) return `No new rows, ${earlier}`;
    const also = removed ? `, ${removed} removed earlier` : "";
    if (!added) return `No new rows, ${counted(held, "row")} already in the ledger${also}`;
    return `Added ${counted(added, "row")}, skipped ${held} already in the ledger${also}`;
  },
});
