import json
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass(frozen=True)
class State:
    start_equity_cents: int
    spy_start_price: float
    started_at: str


def benchmark_equity_cents(state: State, spy_price: float) -> int:
    return round(state.start_equity_cents * spy_price / state.spy_start_price)


def ensure_state(path: Path, equity_cents: int, spy_price: float, today: str) -> State:
    if path.exists():
        return State(**json.loads(path.read_text()))
    state = State(equity_cents, spy_price, today)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(asdict(state), indent=2) + "\n")
    return state
