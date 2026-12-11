from baseline.guardrails import Order

STRATEGY = "ai-hedge-fund-weekly"
BENCHMARK = "SPY"
EXIT = "Re-scored at the next weekly run. Exits when the target weight reaches zero."
FALLBACK = {
    "buy": "Target weight is above the current holding.",
    "sell": "Target weight is below the current holding.",
}


def build_run(
    now: str,
    model: str,
    estimated_usd: float,
    equity_cents: int,
    benchmark_cents: int,
    orders: list[Order],
    theses: dict[str, str],
) -> dict:
    return {
        "id": f"baseline-{now[:10]}",
        "runAt": now,
        "strategy": STRATEGY,
        "model": f"{model} est ${estimated_usd:.2f}",
        "equityCents": equity_cents,
        "benchmarkSymbol": BENCHMARK,
        "benchmarkEquityCents": benchmark_cents,
        "proposals": [
            {
                "symbol": o.symbol,
                "side": o.side,
                "notionalCents": o.notional_cents,
                "thesis": theses.get(o.symbol) or FALLBACK[o.side],
                "exitCondition": EXIT,
            }
            for o in orders
        ],
    }


def post_run(api_url: str, token: str, run: dict, session) -> None:
    response = session.post(
        f"{api_url.rstrip('/')}/api/baseline/runs",
        json=run,
        headers={"Authorization": f"Bearer {token}"},
        timeout=30,
    )
    response.raise_for_status()
