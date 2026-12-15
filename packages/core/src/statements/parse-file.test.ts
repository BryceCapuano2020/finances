import { describe, expect, it } from "vitest";
import { parseStatementFile } from "./parse-file.ts";

const OFX = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKTRANLIST><DTSTART>20300101000000<DTEND>20300131000000
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20300105120000[0:GMT]<TRNAMT>-42.50<NAME>Coffee Stand
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20300120<TRNAMT>1000.00<MEMO>Deposit
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>2957.50<DTASOF>20300131</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe("parseStatementFile", () => {
  it("reads OFX rows, range and closing balance", () => {
    const result = parseStatementFile(OFX);
    expect(result).toEqual({
      ok: true,
      value: {
        rows: [
          { date: "2030-01-05", amount_cents: -4250, description: "Coffee Stand" },
          { date: "2030-01-20", amount_cents: 100000, description: "Deposit" },
        ],
        start: "2030-01-01",
        end: "2030-01-31",
        closingCents: 295750,
      },
    });
  });

  it("reads a signed amount CSV with quotes and US dates", () => {
    const csv = 'Date,Description,Amount\n1/5/2030,"Shop, Inc",-12.30\n01/09/30,Refund,5\n';
    const result = parseStatementFile(csv);
    expect(result).toEqual({
      ok: true,
      value: {
        rows: [
          { date: "2030-01-05", amount_cents: -1230, description: "Shop, Inc" },
          { date: "2030-01-09", amount_cents: 500, description: "Refund" },
        ],
        start: "2030-01-05",
        end: "2030-01-09",
        closingCents: null,
      },
    });
  });

  it("reads debit and credit columns", () => {
    const csv =
      "Posted Date,Details,Debit,Credit\n2030-02-01,Rent,900.00,\n2030-02-03,Pay,,50.25\n";
    const result = parseStatementFile(csv);
    expect(result.ok && result.value.rows.map((r) => r.amount_cents)).toEqual([-90000, 5025]);
  });

  it("refuses files it cannot read", () => {
    expect(parseStatementFile("hello")).toEqual({
      ok: false,
      error: "Needs Date, Description and Amount columns",
    });
    expect(parseStatementFile("Date,Description,Amount\n")).toEqual({
      ok: false,
      error: "No transactions found",
    });
    expect(parseStatementFile("Date,Description,Amount\nsoon,x,1\n").ok).toBe(false);
  });
});
