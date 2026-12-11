import json

from baseline.benchmark import State, benchmark_equity_cents, ensure_state


def test_benchmark_tracks_spy_from_the_first_run():
    state = State(start_equity_cents=10_000_000, spy_start_price=400.0, started_at="2026-01-05")
    assert benchmark_equity_cents(state, 400.0) == 10_000_000
    assert benchmark_equity_cents(state, 440.0) == 11_000_000
    assert benchmark_equity_cents(state, 380.0) == 9_500_000


def test_benchmark_rounds_to_whole_cents():
    state = State(10_000_001, 3.0, "2026-01-05")
    assert benchmark_equity_cents(state, 4.0) == 13_333_335


def test_first_run_creates_and_persists_state(tmp_path):
    path = tmp_path / "state.json"
    state = ensure_state(path, equity_cents=10_000_000, spy_price=400.0, today="2026-01-05")
    assert state == State(10_000_000, 400.0, "2026-01-05")
    assert json.loads(path.read_text()) == {
        "start_equity_cents": 10_000_000,
        "spy_start_price": 400.0,
        "started_at": "2026-01-05",
    }


def test_later_runs_keep_the_original_start(tmp_path):
    path = tmp_path / "state.json"
    ensure_state(path, 10_000_000, 400.0, "2026-01-05")
    state = ensure_state(path, 10_800_000, 430.0, "2026-01-12")
    assert state == State(10_000_000, 400.0, "2026-01-05")
