import requests

from baseline.alpaca import DATA_URL, TIMEOUT

PAGE_LIMIT = 10_000


class AlpacaData:
    def __init__(self, key_id: str, secret: str, session=None):
        self.session = session or requests.Session()
        self.session.headers.update({"APCA-API-KEY-ID": key_id, "APCA-API-SECRET-KEY": secret})

    def _get(self, path: str, params: dict) -> dict:
        response = self.session.request("GET", f"{DATA_URL}{path}", params=params, timeout=TIMEOUT)
        response.raise_for_status()
        return response.json()

    def _pages(self, path: str, params: dict, key: str) -> list[dict]:
        items, token = [], None
        while True:
            page = self._get(path, {**params, **({"page_token": token} if token else {})})
            items += page.get(key) or []
            token = page.get("next_page_token")
            if not token:
                return items

    def bars(self, symbol: str, start: str, end: str, timeframe: str = "1Day") -> list[dict]:
        params = {
            "timeframe": timeframe,
            "start": start,
            "end": end,
            "adjustment": "split",
            "feed": "iex",
            "limit": PAGE_LIMIT,
        }
        raw = self._pages(f"/v2/stocks/{symbol}/bars", params, "bars")
        stamp = 10 if timeframe == "1Day" else 19
        return [
            {
                "time": b["t"][:stamp],
                "open": b["o"],
                "high": b["h"],
                "low": b["l"],
                "close": b["c"],
                "volume": int(b["v"]),
            }
            for b in raw
        ]

    def news(self, symbol: str, start: str, end: str, limit: int) -> list[dict]:
        params = {"symbols": symbol, "start": start, "end": end, "limit": min(limit, 50)}
        raw = self._get("/v1beta1/news", params).get("news") or []
        return [
            {
                "title": n["headline"],
                "source": n.get("source", ""),
                "date": n["created_at"][:10],
                "url": n.get("url"),
            }
            for n in raw
        ]

    def last_price(self, symbol: str) -> float:
        params = {"feed": "iex"}
        return float(self._get(f"/v2/stocks/{symbol}/trades/latest", params)["trade"]["p"])
