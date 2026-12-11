import json
import os
from pathlib import Path

from baseline.guardrails import Order
from baseline.payload import build_run

FIXTURE = Path(__file__).parent.parent / "contract" / "paper_run.json"


def produced() -> dict:
    return build_run(
        now="2026-01-05T14:30:12+00:00",
        model="test-model",
        llm_cost_cents=40,
        equity_cents=10_000_000,
        benchmark_cents=10_100_000,
        orders=[Order("AAA", "buy", 150_000), Order("BBB", "sell", 20_000)],
        theses={"AAA": "cheap and durable"},
    )


def test_run_matches_the_fixture_the_api_validates():
    if os.environ.get("UPDATE_CONTRACT"):
        FIXTURE.write_text(json.dumps(produced(), indent=2) + "\n")
    assert json.loads(FIXTURE.read_text()) == produced()
