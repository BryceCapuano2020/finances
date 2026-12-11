from datetime import date, timedelta

from hedge_fund.data.models import (
    CompanyFacts,
    CompanyNews,
    Earnings,
    EarningsRecord,
    FinancialMetrics,
    InsiderTrade,
    Price,
    PriceSnapshot,
)

from baseline.data.form4 import parse_form4
from baseline.data.xbrl import SHARES, _instants, quarterly_metrics

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
SUBMISSIONS_URL = "https://data.sec.gov/submissions/CIK{cik}.json"
FACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
ARCHIVE_URL = "https://www.sec.gov/Archives/edgar/data/{cik}/{accession}/{document}"
PRICE_LOOKBACK_DAYS = 8 * 365
FORM4_LIMIT = 25

SIC_DIVISIONS = [
    (1, 9, "Agriculture"),
    (10, 14, "Mining"),
    (15, 17, "Construction"),
    (20, 39, "Manufacturing"),
    (40, 49, "Transportation and Utilities"),
    (50, 51, "Wholesale Trade"),
    (52, 59, "Retail Trade"),
    (60, 67, "Finance, Insurance and Real Estate"),
    (70, 89, "Services"),
    (91, 99, "Public Administration"),
]


def sic_sector(sic: str | None) -> str | None:
    if not sic or not sic.isdigit():
        return None
    major = int(sic) // 100
    return next((name for lo, hi, name in SIC_DIVISIONS if lo <= major <= hi), None)


class FreeData:
    def __init__(self, edgar, market):
        self.edgar = edgar
        self.market = market
        self.ciks: dict[str, str] | None = None

    def _cik(self, ticker: str) -> str | None:
        if self.ciks is None:
            rows = self.edgar.json(TICKERS_URL).values()
            self.ciks = {r["ticker"]: str(r["cik_str"]).zfill(10) for r in rows}
        return self.ciks.get(ticker.upper())

    def get_prices(self, ticker, start_date, end_date, **kwargs) -> list[Price]:
        minute = kwargs.get("interval") == "minute"
        bars = self.market.bars(ticker, start_date, end_date, "1Min" if minute else "1Day")
        return [Price(**b) for b in bars]

    def get_snapshot(self, ticker) -> PriceSnapshot | None:
        return PriceSnapshot(ticker=ticker, price=self.market.last_price(ticker), time="")

    def _price_on(self, ticker: str, as_of: str):
        start = (date.fromisoformat(as_of) - timedelta(days=PRICE_LOOKBACK_DAYS)).isoformat()
        closes = sorted((p.time[:10], p.close) for p in self.get_prices(ticker, start, as_of))

        def price_on(day: str):
            known = [c for t, c in closes if t <= day]
            return known[-1] if known else None

        return price_on

    def get_financial_metrics(
        self, ticker, end_date, period="ttm", limit=10
    ) -> list[FinancialMetrics]:
        if period != "ttm":
            raise ValueError("only ttm metrics are supported")
        cik = self._cik(ticker)
        if cik is None:
            return []
        facts = self.edgar.json(FACTS_URL.format(cik=cik))
        rows = quarterly_metrics(ticker, facts, end_date, self._price_on(ticker, end_date))
        return rows[:limit]

    def get_news(self, ticker, end_date, start_date=None, limit=1000) -> list[CompanyNews]:
        start = start_date or (date.fromisoformat(end_date) - timedelta(days=30)).isoformat()
        items = self.market.news(ticker, start, end_date, limit)
        return [CompanyNews(ticker=ticker, **item) for item in items]

    def get_insider_trades(
        self, ticker, end_date, start_date=None, limit=1000
    ) -> list[InsiderTrade]:
        cik = self._cik(ticker)
        if cik is None:
            return []
        recent = self.edgar.json(SUBMISSIONS_URL.format(cik=cik))["filings"]["recent"]
        filings = zip(
            recent["form"],
            recent["filingDate"],
            recent["accessionNumber"],
            recent["primaryDocument"],
            strict=True,
        )
        wanted = [
            (filed, accession, document.rsplit("/", 1)[-1])
            for form, filed, accession, document in filings
            if form == "4" and (start_date or "") <= filed <= end_date
        ][:FORM4_LIMIT]
        trades = []
        for filed, accession, document in wanted:
            url = ARCHIVE_URL.format(
                cik=int(cik), accession=accession.replace("-", ""), document=document
            )
            trades += parse_form4(ticker, self.edgar.text(url), filed)
        return trades[:limit]

    def get_company_facts(self, ticker) -> CompanyFacts | None:
        cik = self._cik(ticker)
        if cik is None:
            return None
        sub = self.edgar.json(SUBMISSIONS_URL.format(cik=cik))
        sic = sub.get("sic")
        return CompanyFacts(
            ticker=ticker,
            name=sub.get("name"),
            cik=cik,
            sector=sic_sector(sic),
            industry=sub.get("sicDescription"),
            sic_code=sic,
            sic_industry=sub.get("sicDescription"),
            sic_sector=sic_sector(sic),
            exchange=(sub.get("exchanges") or [None])[0],
        )

    def get_earnings(self, ticker) -> Earnings | None:
        return None

    def get_earnings_history(self, ticker, limit=12) -> list[EarningsRecord]:
        return []

    def get_market_cap(self, ticker, end_date) -> float | None:
        cik = self._cik(ticker)
        if cik is None:
            return None
        facts = self.edgar.json(FACTS_URL.format(cik=cik))
        counts = _instants(facts, SHARES, "shares", end_date)
        price = self._price_on(ticker, end_date)(end_date)
        return price * counts[max(counts)] if price and counts else None

    def screen(self, as_of, filters, *, order_by=None, limit=0):
        raise NotImplementedError("screening is not available on free data")

    def screener_fields(self):
        raise NotImplementedError("screening is not available on free data")
