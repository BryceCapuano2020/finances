import type { StatementRow } from "../commands/import-statement.ts";

export interface ParsedStatement {
  rows: StatementRow[];
  start: string;
  end: string;
  closingCents: number | null;
}

export type ParseResult = { ok: true; value: ParsedStatement } | { ok: false; error: string };

const toCents = (text: string): number | null => {
  const negative = /^\(.*\)$/.test(text.trim()) || text.includes("-");
  const clean = text.replace(/[^\d.]/g, "");
  if (!/^\d*\.?\d{0,2}$/.test(clean) || clean === "" || clean === ".") return null;
  const [whole = "0", fraction = ""] = clean.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return negative ? -cents : cents;
};

const pad = (n: string) => n.padStart(2, "0");

const toDate = (text: string): string | null => {
  const t = text.trim();
  const ofx = /^(\d{4})(\d{2})(\d{2})/.exec(t);
  if (ofx) return `${ofx[1]}-${ofx[2]}-${ofx[3]}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t);
  if (!us) return null;
  const year = (us[3] ?? "").length === 2 ? `20${us[3]}` : us[3];
  return `${year}-${pad(us[1] ?? "")}-${pad(us[2] ?? "")}`;
};

const finish = (rows: StatementRow[], closingCents: number | null, from?: string, to?: string) => {
  if (!rows.length) return { ok: false, error: "No transactions found" } as const;
  const dates = rows.map((r) => r.date).sort();
  const first = dates[0] as string;
  const last = dates[dates.length - 1] as string;
  const start = from && from < first ? from : first;
  const end = to && to > last ? to : last;
  return { ok: true, value: { rows, start, end, closingCents } } as const;
};

const tag = (block: string, name: string): string | null =>
  new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(block)?.[1]?.trim() ?? null;

const parseOfx = (text: string): ParseResult => {
  const rows: StatementRow[] = [];
  for (const match of text.matchAll(
    /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi,
  )) {
    const block = match[1] ?? "";
    const date = toDate(tag(block, "DTPOSTED") ?? "");
    const amount = toCents(tag(block, "TRNAMT") ?? "");
    if (!date || amount === null)
      return { ok: false, error: "A transaction is missing its date or amount" };
    rows.push({
      date,
      amount_cents: amount,
      description: tag(block, "NAME") ?? tag(block, "MEMO") ?? "",
    });
  }
  const balance = /<LEDGERBAL>([\s\S]*?)(?=<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|$)/i.exec(text)?.[1];
  const closing = balance ? toCents(tag(balance, "BALAMT") ?? "") : null;
  const from = toDate(tag(text, "DTSTART") ?? "") ?? undefined;
  const to = toDate(tag(text, "DTEND") ?? "") ?? undefined;
  return finish(rows, closing, from, to);
};

const splitCsv = (text: string): string[][] =>
  text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => {
      const cells: string[] = [];
      let cell = "";
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"' && quoted && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') quoted = !quoted;
        else if (ch === "," && !quoted) {
          cells.push(cell.trim());
          cell = "";
        } else cell += ch;
      }
      cells.push(cell.trim());
      return cells;
    });

const column = (header: string[], pattern: RegExp) => header.findIndex((h) => pattern.test(h));

const parseCsv = (text: string): ParseResult => {
  const [header = [], ...body] = splitCsv(text);
  const date = column(header, /date/i);
  const description = column(header, /desc|memo|payee|name|detail/i);
  const amount = column(header, /^amount$/i);
  const debit = column(header, /debit|withdrawal/i);
  const credit = column(header, /credit|deposit/i);
  if (date < 0 || description < 0 || (amount < 0 && debit < 0 && credit < 0))
    return { ok: false, error: "Needs Date, Description and Amount columns" };
  const rows: StatementRow[] = [];
  for (const cells of body) {
    const day = toDate(cells[date] ?? "");
    const value =
      amount >= 0
        ? toCents(cells[amount] ?? "")
        : (toCents(cells[credit] ?? "") ?? 0) - Math.abs(toCents(cells[debit] ?? "") ?? 0);
    if (!day || value === null)
      return { ok: false, error: `Could not read the row "${cells.join(",")}"` };
    rows.push({ date: day, amount_cents: value, description: cells[description] ?? "" });
  }
  return finish(rows, null);
};

export const parseStatementFile = (text: string): ParseResult =>
  /<OFX>|<STMTTRN>/i.test(text) ? parseOfx(text) : parseCsv(text);
