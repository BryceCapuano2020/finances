import math
import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import requests
import yaml

from baseline.alpaca import PAPER_URL, AlpacaPaper
from baseline.benchmark import benchmark_equity_cents, ensure_state
from baseline.cost import BudgetExceeded, ensure_within, estimate_usd
from baseline.guardrails import plan_orders, target_cents
from baseline.payload import BENCHMARK, build_run, post_run, remaining_cents

ROOT = Path(__file__).resolve().parents[2]
MANDATE = ROOT / "mandate.yaml"
FREE_TICKERS = frozenset({"AAPL", "GOOGL", "MSFT", "NVDA", "TSLA"})
DEFAULT_UNIVERSE = ",".join(sorted(FREE_TICKERS))
DEFAULT_MODEL = "claude-sonnet-5-5"


@dataclass(frozen=True)
class Decision:
    weights: dict[str, float]
    theses: dict[str, str]


@dataclass(frozen=True)
class Settings:
    universe: list[str]
    analysts: int
    model: str
    max_run_usd: float
    price_in: float
    price_out: float
    state_path: Path


def load_settings(env: Mapping[str, str]) -> Settings:
    strategies = yaml.safe_load(MANDATE.read_text())["strategies"]
    tickers = env.get("BASELINE_UNIVERSE", DEFAULT_UNIVERSE).replace(" ", "").upper()
    universe = [t for t in tickers.split(",") if t]
    unsupported = sorted(set(universe) - FREE_TICKERS)
    if unsupported:
        raise ValueError(f"not in the free data list: {', '.join(unsupported)}")
    return Settings(
        universe=universe,
        analysts=sum(len(s["models"]) for s in strategies),
        model=env.get("BASELINE_MODEL", DEFAULT_MODEL),
        max_run_usd=float(env.get("MAX_RUN_USD", "2.00")),
        price_in=float(env.get("PRICE_IN_USD_PER_MTOK", "5")),
        price_out=float(env.get("PRICE_OUT_USD_PER_MTOK", "25")),
        state_path=Path(env.get("STATE_PATH", ROOT / "state.json")),
    )


def build_broker(env: Mapping[str, str]) -> AlpacaPaper:
    return AlpacaPaper(
        env["ALPACA_API_KEY_ID"],
        env["ALPACA_API_SECRET_KEY"],
        base_url=env.get("ALPACA_BASE_URL", PAPER_URL),
    )


def execute(
    settings: Settings,
    broker,
    decide: Callable[[list[str]], Decision],
    post: Callable[[dict], None],
    now: str,
    remaining: Callable[[], int],
) -> dict:
    estimate = estimate_usd(
        len(settings.universe), settings.analysts, settings.price_in, settings.price_out
    )
    ensure_within(estimate, settings.max_run_usd)
    cost_cents = math.ceil(estimate * 100)
    left = remaining()
    if cost_cents > left:
        raise BudgetExceeded(
            f"estimated {cost_cents} cents exceeds the monthly budget left, {left}"
        )
    equity = broker.equity_cents()
    held = broker.positions()
    state = ensure_state(settings.state_path, equity, broker.last_price(BENCHMARK), now[:10])
    decision = decide(settings.universe)
    orders = plan_orders(target_cents(decision.weights, equity), held, equity)
    for order in orders:
        broker.submit(order)
    benchmark = benchmark_equity_cents(state, broker.last_price(BENCHMARK))
    run = build_run(now, settings.model, cost_cents, equity, benchmark, orders, decision.theses)
    post(run)
    return run


def main() -> None:
    from baseline.hedge import make_decider

    env = os.environ
    settings = load_settings(env)
    os.environ["HEDGE_FUND_LLM_MODEL"] = settings.model
    api_url, token = env["API_URL"], env["BASELINE_TOKEN"]
    session = requests.Session()
    run = execute(
        settings,
        build_broker(env),
        make_decider(MANDATE),
        lambda r: post_run(api_url, token, r, session),
        datetime.now(UTC).isoformat(timespec="seconds"),
        lambda: remaining_cents(api_url, token, session),
    )
    print(
        f"{run['id']}: {len(run['proposals'])} orders, {run['model']} {run['llmCostCents']} cents"
    )
