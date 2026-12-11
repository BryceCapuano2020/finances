from datetime import date

from hedge_fund.data.models import FinancialMetrics

REVENUE = [
    "Revenues",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueNet",
]
NET_INCOME = ["NetIncomeLoss", "ProfitLoss"]
GROSS_PROFIT = ["GrossProfit"]
COST = ["CostOfRevenue", "CostOfGoodsAndServicesSold"]
OPERATING_INCOME = ["OperatingIncomeLoss"]
OPERATING_CASH = ["NetCashProvidedByUsedInOperatingActivities"]
CAPEX = ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"]
EPS = ["EarningsPerShareDiluted", "EarningsPerShareBasic"]
EQUITY = [
    "StockholdersEquity",
    "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
]
CURRENT_ASSETS = ["AssetsCurrent"]
CURRENT_LIABILITIES = ["LiabilitiesCurrent"]
LONG_DEBT = ["LongTermDebtNoncurrent", "LongTermDebt"]
SHORT_DEBT = ["DebtCurrent", "LongTermDebtCurrent", "ShortTermBorrowings"]
SHARES = ["CommonStockSharesOutstanding"]

QUARTER_DAYS = range(80, 101)
YEAR_DAYS = range(350, 381)


def _day(value: str) -> date:
    return date.fromisoformat(value)


def _known(facts: dict, tags: list[str], unit: str, as_of: str) -> list[dict]:
    chosen: dict[tuple, dict] = {}
    gaap = facts.get("facts", {}).get("us-gaap", {})
    for tag in tags:
        latest: dict[tuple, dict] = {}
        for e in gaap.get(tag, {}).get("units", {}).get(unit, []):
            if e["filed"] > as_of:
                continue
            key = (e.get("start"), e["end"])
            if key not in latest or e["filed"] >= latest[key]["filed"]:
                latest[key] = e
        for key, e in latest.items():
            chosen.setdefault(key, e)
    return list(chosen.values())


def _quarters(entries: list[dict]) -> dict[str, tuple[float, str]]:
    found: dict[str, dict] = {}
    years = []
    for e in entries:
        if "start" not in e:
            continue
        days = (_day(e["end"]) - _day(e["start"])).days
        if days in QUARTER_DAYS:
            found[e["end"]] = e
        elif days in YEAR_DAYS:
            years.append(e)
    out = {end: (e["val"], e["filed"]) for end, e in found.items()}
    for year in years:
        parts = [e for end, e in found.items() if year["start"] <= e["start"] and end < year["end"]]
        if len(parts) == 3 and year["end"] not in out:
            out[year["end"]] = (year["val"] - sum(p["val"] for p in parts), year["filed"])
    return out


def _flow(facts, tags, unit, as_of):
    return _quarters(_known(facts, tags, unit, as_of))


def _gross(facts, as_of, revenue):
    direct = _flow(facts, GROSS_PROFIT, "USD", as_of)
    if direct:
        return direct
    cost = _flow(facts, COST, "USD", as_of)
    return {e: (revenue[e][0] - cost[e][0], cost[e][1]) for e in cost if e in revenue}


def _instants(facts, tags, unit, as_of):
    return {e["end"]: e["val"] for e in _known(facts, tags, unit, as_of) if "start" not in e}


def _ttm(series: dict, ends: list[str]):
    return sum(series[e][0] for e in ends) if all(e in series for e in ends) else None


def _div(a, b):
    return a / b if a is not None and b else None


def _anchor_runs(ends: list[str]) -> list[list[str]]:
    runs = []
    for i in range(3, len(ends)):
        window = ends[i - 3 : i + 1]
        gaps = [(_day(b) - _day(a)).days for a, b in zip(window, window[1:], strict=False)]
        if all(80 <= g <= 105 for g in gaps):
            runs.append(window)
    return runs


def quarterly_metrics(ticker: str, facts: dict, as_of: str, price_on) -> list[FinancialMetrics]:
    revenue = _flow(facts, REVENUE, "USD", as_of)
    income = _flow(facts, NET_INCOME, "USD", as_of)
    gross = _gross(facts, as_of, revenue)
    operating = _flow(facts, OPERATING_INCOME, "USD", as_of)
    cash = _flow(facts, OPERATING_CASH, "USD", as_of)
    capex = _flow(facts, CAPEX, "USD", as_of)
    eps = _flow(facts, EPS, "USD/shares", as_of)
    equity = _instants(facts, EQUITY, "USD", as_of)
    cur_assets = _instants(facts, CURRENT_ASSETS, "USD", as_of)
    cur_liab = _instants(facts, CURRENT_LIABILITIES, "USD", as_of)
    long_debt = _instants(facts, LONG_DEBT, "USD", as_of)
    short_debt = _instants(facts, SHORT_DEBT, "USD", as_of)
    shares = _instants(facts, SHARES, "shares", as_of)

    raw = {}
    for ends in _anchor_runs(sorted(income)):
        end = ends[-1]
        free_cash = None
        if _ttm(cash, ends) is not None and _ttm(capex, ends) is not None:
            free_cash = _ttm(cash, ends) - _ttm(capex, ends)
        raw[end] = {
            "filed": income[end][1],
            "revenue": _ttm(revenue, ends),
            "income": _ttm(income, ends),
            "gross": _ttm(gross, ends),
            "operating": _ttm(operating, ends),
            "free_cash": free_cash,
            "eps": _ttm(eps, ends),
        }

    rows = []
    for end in sorted(raw, reverse=True):
        r = raw[end]
        prior_end = next((e for e in raw if 360 <= (_day(end) - _day(e)).days <= 370), None)
        prior = raw[prior_end]["revenue"] if prior_end else None
        count = shares.get(end)
        price = price_on(r["filed"])
        debt = None
        if end in long_debt or end in short_debt:
            debt = long_debt.get(end, 0) + short_debt.get(end, 0)
        book = equity.get(end)
        rows.append(
            FinancialMetrics(
                ticker=ticker,
                report_period=end,
                period="ttm",
                currency="USD",
                filing_date=r["filed"],
                market_cap=price * count if price and count else None,
                price_to_earnings_ratio=_div(price, r["eps"])
                if r["eps"] and r["eps"] > 0
                else None,
                gross_margin=_div(r["gross"], r["revenue"]),
                operating_margin=_div(r["operating"], r["revenue"]),
                net_margin=_div(r["income"], r["revenue"]),
                return_on_equity=_div(r["income"], book),
                debt_to_equity=_div(debt, book),
                current_ratio=_div(cur_assets.get(end), cur_liab.get(end)),
                revenue_growth=_div(r["revenue"], prior) - 1 if prior and r["revenue"] else None,
                earnings_per_share=r["eps"],
                book_value_per_share=_div(book, count),
                free_cash_flow_per_share=_div(r["free_cash"], count),
            )
        )
    return rows
