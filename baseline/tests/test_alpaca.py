import pytest

from baseline.alpaca import DATA_URL, PAPER_URL, AlpacaPaper
from baseline.guardrails import Order


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


class FakeSession:
    def __init__(self, replies):
        self.replies = replies
        self.calls = []
        self.headers = {}

    def request(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        return FakeResponse(self.replies[(method, url)])


def client(replies, base_url=PAPER_URL):
    session = FakeSession(replies)
    return AlpacaPaper("key-id", "secret", base_url=base_url, session=session), session


@pytest.mark.parametrize(
    "url",
    [
        "https://api.alpaca.markets",
        "http://paper-api.alpaca.markets",
        "https://paper-api.alpaca.markets.evil.test",
        "https://evil.test/https://paper-api.alpaca.markets",
        "https://paper-api.alpaca.markets/v2",
        "",
    ],
)
def test_refuses_any_url_but_paper(url):
    with pytest.raises(ValueError, match="paper"):
        AlpacaPaper("key-id", "secret", base_url=url, session=FakeSession({}))


def test_accepts_paper_url_with_trailing_slash():
    AlpacaPaper("key-id", "secret", base_url=PAPER_URL + "/", session=FakeSession({}))


def test_sends_credentials_as_headers_only():
    api, session = client({})
    assert session.headers == {"APCA-API-KEY-ID": "key-id", "APCA-API-SECRET-KEY": "secret"}
    assert api is not None


def test_reads_equity_in_cents():
    api, _ = client({("GET", f"{PAPER_URL}/v2/account"): {"equity": "100234.56"}})
    assert api.equity_cents() == 10_023_456


def test_reads_equity_positions_in_cents_and_skips_other_assets():
    api, _ = client(
        {
            ("GET", f"{PAPER_URL}/v2/positions"): [
                {"symbol": "AAA", "market_value": "1500.25", "asset_class": "us_equity"},
                {"symbol": "BBB", "market_value": "-20.00", "asset_class": "us_equity"},
                {
                    "symbol": "AAA250117C00100000",
                    "market_value": "99.00",
                    "asset_class": "us_option",
                },
            ]
        }
    )
    assert api.positions() == {"AAA": 150_025, "BBB": -2_000}


def test_submits_a_notional_market_order_to_the_paper_host():
    api, session = client({("POST", f"{PAPER_URL}/v2/orders"): {"id": "o1"}})
    api.submit(Order("AAA", "buy", 123_456))
    method, url, kwargs = session.calls[0]
    assert (method, url) == ("POST", f"{PAPER_URL}/v2/orders")
    assert kwargs["json"] == {
        "symbol": "AAA",
        "side": "buy",
        "type": "market",
        "time_in_force": "day",
        "notional": "1234.56",
    }


def test_every_call_stays_on_known_hosts():
    api, session = client(
        {
            ("GET", f"{PAPER_URL}/v2/account"): {"equity": "1.00"},
            ("GET", f"{PAPER_URL}/v2/positions"): [],
            ("POST", f"{PAPER_URL}/v2/orders"): {},
            ("GET", f"{DATA_URL}/v2/stocks/SPY/trades/latest"): {"trade": {"p": 512.34}},
        }
    )
    api.equity_cents()
    api.positions()
    api.submit(Order("AAA", "sell", 500))
    assert api.last_price("SPY") == 512.34
    assert all(url.startswith((PAPER_URL, DATA_URL)) for _, url, _ in session.calls)
