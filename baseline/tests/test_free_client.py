import pytest
from synthetic import CIK, FORM4, SUBMISSIONS, TICKERS, company_facts

from baseline.data.client import FreeData

SEC = "https://data.sec.gov"
ALP = "https://data.alpaca.markets"


class Edgar:
    def __init__(self):
        self.urls = []

    def json(self, url, params=None):
        self.urls.append(url)
        if url.endswith("company_tickers.json"):
            return TICKERS
        if "/submissions/" in url:
            return SUBMISSIONS
        if "/companyfacts/" in url:
            return company_facts()
        raise AssertionError(url)

    def text(self, url, params=None):
        self.urls.append(url)
        assert url == f"https://www.sec.gov/Archives/edgar/data/{CIK}/000123456726000001/form4a.xml"
        return FORM4


class Market:
    def __init__(self):
        self.calls = []

    def bars(self, symbol, start, end, timeframe="1Day"):
        self.calls.append(("bars", symbol, start, end, timeframe))
        return [
            b
            for b in [
                {"time": "2020-01-02", "open": 40, "high": 40, "low": 40, "close": 40, "volume": 1},
                {
                    "time": "2026-03-02",
                    "open": 50,
                    "high": 52,
                    "low": 49,
                    "close": 51,
                    "volume": 1000,
                },
                {
                    "time": "2026-03-03",
                    "open": 51,
                    "high": 53,
                    "low": 50,
                    "close": 52,
                    "volume": 1200,
                },
            ]
            if start <= b["time"] <= end
        ]

    def news(self, symbol, start, end, limit):
        return [{"title": "T", "source": "s", "date": "2026-03-03", "url": "u"}]

    def last_price(self, symbol):
        return 52.0


@pytest.fixture
def data():
    return FreeData(Edgar(), Market())


def test_prices_become_price_models(data):
    prices = data.get_prices("EXMP", "2026-03-01", "2026-03-05")
    assert [p.close for p in prices] == [51, 52]
    assert prices[0].time == "2026-03-02"
    assert prices[0].volume == 1000


def test_minute_interval_asks_for_minute_bars():
    market = Market()
    FreeData(Edgar(), market).get_prices("EXMP", "2026-03-01", "2026-03-01", interval="minute")
    assert market.calls[0][-1] == "1Min"


def test_metrics_are_ttm_newest_first_and_point_in_time(data):
    rows = data.get_financial_metrics("EXMP", "2026-12-11", period="ttm", limit=5)
    assert len(rows) == 5
    assert rows[0].report_period > rows[1].report_period
    assert rows[0].market_cap is not None
    assert (
        data.get_financial_metrics("EXMP", "2026-02-15", limit=20)[0].report_period == "2025-09-30"
    )


def test_only_ttm_is_supported(data):
    with pytest.raises(ValueError, match="ttm"):
        data.get_financial_metrics("EXMP", "2026-12-11", period="annual")


def test_company_facts_carry_sector_and_industry(data):
    facts = data.get_company_facts("EXMP")
    assert facts.industry == "Electronic Computers"
    assert facts.sector == "Manufacturing"
    assert facts.cik == str(CIK).zfill(10)


def test_unknown_ticker_has_no_facts(data):
    assert data.get_company_facts("NOPE") is None
    assert data.get_financial_metrics("NOPE", "2026-12-11") == []


def test_news_and_snapshot(data):
    assert data.get_news("EXMP", "2026-03-05", "2026-03-01", limit=5)[0].title == "T"
    assert data.get_snapshot("EXMP").price == 52.0


def test_market_cap_is_price_times_shares(data):
    assert data.get_market_cap("EXMP", "2026-12-11") == pytest.approx(52.0 * 100)


def test_insider_trades_from_form_4_filings(data):
    trades = data.get_insider_trades("EXMP", "2026-03-31", start_date="2026-03-01")
    assert [t.name for t in trades] == ["Doe Jane"]


def test_insider_trades_respect_the_date_window(data):
    assert data.get_insider_trades("EXMP", "2026-03-31", start_date="2026-03-06") == []


def test_unsupported_parts_degrade_to_nothing(data):
    assert data.get_earnings("EXMP") is None
    assert data.get_earnings_history("EXMP") == []
