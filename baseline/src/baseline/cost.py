TOKENS_IN_PER_CALL = 6_000
TOKENS_OUT_PER_CALL = 800


class BudgetExceeded(RuntimeError):
    pass


def estimate_usd(
    tickers: int,
    analysts: int,
    price_in: float,
    price_out: float,
    tokens_in: int = TOKENS_IN_PER_CALL,
    tokens_out: int = TOKENS_OUT_PER_CALL,
) -> float:
    per_call = (tokens_in * price_in + tokens_out * price_out) / 1_000_000
    return tickers * analysts * per_call


def ensure_within(estimate: float, cap: float) -> None:
    if estimate > cap:
        raise BudgetExceeded(f"estimated ${estimate:.2f} exceeds the run cap ${cap:.2f}")
