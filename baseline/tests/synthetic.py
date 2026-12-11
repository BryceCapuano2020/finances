from datetime import date, timedelta

QUARTER_ENDS = [
    (y, m, d) for y in (2023, 2024, 2025) for m, d in ((3, 31), (6, 30), (9, 30), (12, 31))
]
CIK = 1234567


def _iso(d: date) -> str:
    return d.isoformat()


def _quarter(i: int) -> tuple[date, date]:
    y, m, d = QUARTER_ENDS[i]
    end = date(y, m, d)
    return end - timedelta(days=89), end


def _fy_start(i: int) -> date:
    return date(QUARTER_ENDS[i][0], 1, 1)


def rev(i):
    return 1000 + 10 * i


def ni(i):
    return 100 + i


def gp(i):
    return 400 + 2 * i


def oi(i):
    return 150 + i


def ocf(i):
    return 200 + i


def capex(_):
    return 50


def eps(i):
    return round(1 + 0.01 * i, 2)


FLOW = {
    "RevenueFromContractWithCustomerExcludingAssessedTax": (rev, "USD"),
    "NetIncomeLoss": (ni, "USD"),
    "GrossProfit": (gp, "USD"),
    "OperatingIncomeLoss": (oi, "USD"),
    "NetCashProvidedByUsedInOperatingActivities": (ocf, "USD"),
    "PaymentsToAcquirePropertyPlantAndEquipment": (capex, "USD"),
    "EarningsPerShareDiluted": (eps, "USD/shares"),
}

STOCK = {
    "StockholdersEquity": (5000, "USD"),
    "Assets": (12000, "USD"),
    "AssetsCurrent": (2000, "USD"),
    "LiabilitiesCurrent": (1000, "USD"),
    "LongTermDebtNoncurrent": (800, "USD"),
    "DebtCurrent": (200, "USD"),
    "CommonStockSharesOutstanding": (100, "shares"),
}


def _flow_entries(fn):
    out = []
    for i, (y, _m, _d) in enumerate(QUARTER_ENDS):
        q = i % 4
        start, end = _quarter(i)
        if q < 3:
            out.append(
                {
                    "start": _iso(start),
                    "end": _iso(end),
                    "val": fn(i),
                    "fy": y,
                    "fp": f"Q{q + 1}",
                    "form": "10-Q",
                    "filed": _iso(end + timedelta(days=40)),
                }
            )
            if q > 0:
                out.append(
                    {
                        "start": _iso(_fy_start(i)),
                        "end": _iso(end),
                        "val": sum(fn(j) for j in range(i - q, i + 1)),
                        "fy": y,
                        "fp": f"Q{q + 1}",
                        "form": "10-Q",
                        "filed": _iso(end + timedelta(days=40)),
                    }
                )
        else:
            out.append(
                {
                    "start": _iso(_fy_start(i)),
                    "end": _iso(end),
                    "val": round(sum(fn(j) for j in range(i - 3, i + 1)), 2),
                    "fy": y,
                    "fp": "FY",
                    "form": "10-K",
                    "filed": _iso(end + timedelta(days=60)),
                }
            )
    return out


def _stock_entries(value):
    out = []
    for i, (y, m, d) in enumerate(QUARTER_ENDS):
        end = date(y, m, d)
        form, days = ("10-K", 60) if i % 4 == 3 else ("10-Q", 40)
        out.append(
            {
                "end": _iso(end),
                "val": value,
                "fy": y,
                "fp": "FY" if i % 4 == 3 else f"Q{i % 4 + 1}",
                "form": form,
                "filed": _iso(end + timedelta(days=days)),
            }
        )
    return out


def company_facts():
    gaap = {}
    for tag, (fn, unit) in FLOW.items():
        gaap[tag] = {"units": {unit: _flow_entries(fn)}}
    for tag, (value, unit) in STOCK.items():
        gaap[tag] = {"units": {unit: _stock_entries(value)}}
    return {"cik": CIK, "entityName": "Example Corp", "facts": {"us-gaap": gaap, "dei": {}}}


TICKERS = {"0": {"cik_str": CIK, "ticker": "EXMP", "title": "Example Corp"}}

SUBMISSIONS = {
    "cik": str(CIK),
    "name": "Example Corp",
    "sic": "3571",
    "sicDescription": "Electronic Computers",
    "exchanges": ["Nasdaq"],
    "filings": {
        "recent": {
            "accessionNumber": [
                "0001234567-26-000001",
                "0001234567-26-000002",
                "0001234567-26-000003",
            ],
            "filingDate": ["2026-03-05", "2026-02-20", "2026-02-01"],
            "form": ["4", "10-K", "4"],
            "primaryDocument": ["xslF345X05/form4a.xml", "tenk.htm", "xslF345X05/form4b.xml"],
        }
    },
}

FORM4 = """<?xml version="1.0"?>
<ownershipDocument>
  <issuer><issuerCik>0001234567</issuerCik><issuerTradingSymbol>EXMP</issuerTradingSymbol></issuer>
  <reportingOwner>
    <reportingOwnerId><rptOwnerName>Doe Jane</rptOwnerName></reportingOwnerId>
    <reportingOwnerRelationship>
      <isDirector>1</isDirector><isOfficer>1</isOfficer><officerTitle>CFO</officerTitle>
    </reportingOwnerRelationship>
  </reportingOwner>
  <nonDerivativeTable>
    <nonDerivativeTransaction>
      <securityTitle><value>Common Stock</value></securityTitle>
      <transactionDate><value>2026-03-03</value></transactionDate>
      <transactionCoding><transactionCode>S</transactionCode></transactionCoding>
      <transactionAmounts>
        <transactionShares><value>1000</value></transactionShares>
        <transactionPricePerShare><value>50.5</value></transactionPricePerShare>
        <transactionAcquiredDisposedCode><value>D</value></transactionAcquiredDisposedCode>
      </transactionAmounts>
      <postTransactionAmounts><sharesOwnedFollowingTransaction><value>9000</value></sharesOwnedFollowingTransaction></postTransactionAmounts>
    </nonDerivativeTransaction>
  </nonDerivativeTable>
</ownershipDocument>
"""

BARS = {
    "bars": [
        {"t": "2026-03-02T05:00:00Z", "o": 50.0, "h": 52.0, "l": 49.0, "c": 51.0, "v": 1000},
        {"t": "2026-03-03T05:00:00Z", "o": 51.0, "h": 53.0, "l": 50.0, "c": 52.0, "v": 1200},
    ],
    "next_page_token": None,
}

NEWS = {
    "news": [
        {
            "headline": "Example Corp posts results",
            "source": "benzinga",
            "created_at": "2026-03-03T14:00:00Z",
            "url": "https://news.example.test/a",
        }
    ],
    "next_page_token": None,
}
