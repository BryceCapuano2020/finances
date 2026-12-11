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
    llm_cost_cents: int,
    equity_cents: int,
    benchmark_cents: int,
    orders: list[Order],
    theses: dict[str, str],
) -> dict:
    return {
        "id": f"baseline-{now[:10]}",
        "runAt": now,
        "strategy": STRATEGY,
        "model": model,
        "equityCents": equity_cents,
        "benchmarkSymbol": BENCHMARK,
        "benchmarkEquityCents": benchmark_cents,
        "llmCostCents": llm_cost_cents,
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


def api_headers(env) -> dict:
    return {
        "Authorization": f"Bearer {env['BASELINE_TOKEN']}",
        "CF-Access-Client-Id": env["CF_ACCESS_CLIENT_ID"],
        "CF-Access-Client-Secret": env["CF_ACCESS_CLIENT_SECRET"],
    }


def post_run(api_url: str, headers: dict, run: dict, session) -> None:
    response = session.post(
        f"{api_url.rstrip('/')}/api/baseline/runs",
        json=run,
        headers=headers,
        timeout=30,
    )
    response.raise_for_status()


def remaining_cents(api_url: str, headers: dict, session) -> int:
    response = session.get(
        f"{api_url.rstrip('/')}/api/llm/budget",
        headers=headers,
        timeout=30,
    )
    response.raise_for_status()
    return int(response.json()["remainingCents"])
