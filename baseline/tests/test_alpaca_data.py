from synthetic import BARS, NEWS

from baseline.alpaca import DATA_URL
from baseline.data.alpaca_data import AlpacaData


class Reply:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


class Session:
    def __init__(self, replies):
        self.headers = {}
        self.replies = replies
        self.calls = []

    def request(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        return Reply(self.replies[url].pop(0))


def test_bars_follow_pagination_and_use_the_data_host():
    page1 = {**BARS, "next_page_token": "tok"}
    page2 = {
        "bars": [{"t": "2026-03-04T05:00:00Z", "o": 1, "h": 2, "l": 1, "c": 2, "v": 5}],
        "next_page_token": None,
    }
    url = f"{DATA_URL}/v2/stocks/EXMP/bars"
    session = Session({url: [page1, page2]})
    api = AlpacaData("k", "s", session=session)
    bars = api.bars("EXMP", "2026-03-01", "2026-03-05")
    assert [b["time"] for b in bars] == ["2026-03-02", "2026-03-03", "2026-03-04"]
    assert bars[0]["close"] == 51.0
    assert session.calls[1][2]["params"]["page_token"] == "tok"
    assert session.calls[0][2]["params"]["feed"] == "iex"
    assert session.calls[0][2]["params"]["timeframe"] == "1Day"
    assert all(u.startswith(DATA_URL) for _, u, _ in session.calls)
    assert session.headers == {"APCA-API-KEY-ID": "k", "APCA-API-SECRET-KEY": "s"}


def test_news_maps_headlines():
    url = f"{DATA_URL}/v1beta1/news"
    api = AlpacaData("k", "s", session=Session({url: [NEWS]}))
    (item,) = api.news("EXMP", "2026-03-01", "2026-03-05", 10)
    assert item == {
        "title": "Example Corp posts results",
        "source": "benzinga",
        "date": "2026-03-03",
        "url": "https://news.example.test/a",
    }


def test_last_price():
    url = f"{DATA_URL}/v2/stocks/EXMP/trades/latest"
    api = AlpacaData("k", "s", session=Session({url: [{"trade": {"p": 12.5}}]}))
    assert api.last_price("EXMP") == 12.5
