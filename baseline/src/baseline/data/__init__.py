from collections.abc import Mapping

import requests

from baseline.data.alpaca_data import AlpacaData
from baseline.data.client import FreeData
from baseline.data.fetch import Fetcher


def build_data(env: Mapping[str, str]) -> FreeData:
    agent = env["SEC_USER_AGENT"]
    if "@" not in agent:
        raise ValueError("SEC_USER_AGENT must include a contact email, as SEC EDGAR requires")
    edgar = Fetcher(requests.Session(), agent)
    market = AlpacaData(env["ALPACA_API_KEY_ID"], env["ALPACA_API_SECRET_KEY"])
    return FreeData(edgar, market)
