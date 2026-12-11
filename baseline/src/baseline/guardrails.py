from dataclasses import dataclass
from typing import Literal

MAX_POSITION = 0.20
MAX_TURNOVER = 0.50
MIN_ORDER_CENTS = 100


@dataclass(frozen=True)
class Order:
    symbol: str
    side: Literal["buy", "sell"]
    notional_cents: int


def target_cents(weights: dict[str, float], equity_cents: int) -> dict[str, int]:
    capped = {s: min(w, MAX_POSITION) for s, w in weights.items() if w > 0}
    scale = min(1.0, 1.0 / sum(capped.values())) if capped else 1.0
    return {s: int(equity_cents * w * scale) for s, w in capped.items()}


def plan_orders(targets: dict[str, int], held: dict[str, int], equity_cents: int) -> list[Order]:
    deltas = {s: targets.get(s, 0) - held.get(s, 0) for s in targets.keys() | held.keys()}
    deltas = {s: d for s, d in deltas.items() if abs(d) >= MIN_ORDER_CENTS}
    turnover = sum(abs(d) for d in deltas.values())
    scale = min(1.0, equity_cents * MAX_TURNOVER / turnover) if turnover else 1.0
    orders = [
        Order(s, "buy" if d > 0 else "sell", int(abs(d) * scale)) for s, d in sorted(deltas.items())
    ]
    kept = [o for o in orders if o.notional_cents >= MIN_ORDER_CENTS]
    return sorted(kept, key=lambda o: o.side != "sell")
