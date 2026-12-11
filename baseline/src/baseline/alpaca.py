from decimal import Decimal

import requests

from baseline.guardrails import Order

PAPER_URL = "https://paper-api.alpaca.markets"
DATA_URL = "https://data.alpaca.markets"
TIMEOUT = 30


def to_cents(amount: str) -> int:
    return int((Decimal(amount) * 100).to_integral_value())


def notional(cents: int) -> str:
    return f"{cents // 100}.{cents % 100:02d}"


class AlpacaPaper:
    def __init__(self, key_id: str, secret: str, base_url: str = PAPER_URL, session=None):
        if base_url.rstrip("/") != PAPER_URL:
            raise ValueError(f"refusing {base_url!r}: only the paper API {PAPER_URL} is allowed")
        self.base_url = PAPER_URL
        self.session = session or requests.Session()
        self.session.headers.update({"APCA-API-KEY-ID": key_id, "APCA-API-SECRET-KEY": secret})

    def _call(self, method: str, url: str, **kwargs):
        response = self.session.request(method, url, timeout=TIMEOUT, **kwargs)
        response.raise_for_status()
        return response.json()

    def equity_cents(self) -> int:
        return to_cents(self._call("GET", f"{self.base_url}/v2/account")["equity"])

    def positions(self) -> dict[str, int]:
        rows = self._call("GET", f"{self.base_url}/v2/positions")
        return {
            r["symbol"]: to_cents(r["market_value"])
            for r in rows
            if r["asset_class"] == "us_equity"
        }

    def last_price(self, symbol: str) -> float:
        url = f"{DATA_URL}/v2/stocks/{symbol}/trades/latest"
        return float(self._call("GET", url, params={"feed": "iex"})["trade"]["p"])

    def submit(self, order: Order) -> None:
        self._call(
            "POST",
            f"{self.base_url}/v2/orders",
            json={
                "symbol": order.symbol,
                "side": order.side,
                "type": "market",
                "time_in_force": "day",
                "notional": notional(order.notional_cents),
            },
        )
