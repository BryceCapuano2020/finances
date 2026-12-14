import { freshRows, importStatement, importStatementArgs } from "@finances/core";
import { ok } from "../../contract.ts";
import { commandTool } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { accountsOf, reference, resolveOne } from "./refs.ts";

type ImportInput = Parameters<typeof importStatement.plan>[1];
type ImportArgs = Omit<ImportInput, "import_id" | "existing" | "newest_balance_date">;

export const importStatementTool = commandTool<ImportArgs, ImportInput>({
  name: "import_statement",
  title: "Import statement",
  description:
    "Adds a statement's rows and closing balance to a manual or Monarch-imported account. The newest statement also sets the account balance. Refuses when opening plus rows does not equal closing. Skips rows the ledger holds.",
  input: importStatementArgs,
  command: importStatement,
  async prepare(args, ctx) {
    const account = resolveOne(accountsOf(await reference(ctx)), args.account, "account");
    if (!account.ok) return account;
    return ok({
      ...args,
      account: account.value,
      import_id: `import:${crypto.randomUUID()}`,
      existing: await ctx.ledger.statementRows(account.value, args.start, args.end),
      newest_balance_date: await ctx.ledger.newestBalanceDate(account.value),
    });
  },
  summary: (_, __, input) => {
    const added = freshRows(input.rows, input.existing).length;
    if (!added) return `No new rows, ${counted(input.rows.length, "row")} already in the ledger`;
    return `Added ${counted(added, "row")}, skipped ${input.rows.length - added} already in the ledger`;
  },
});
