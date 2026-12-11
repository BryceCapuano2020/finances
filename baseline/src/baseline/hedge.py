from datetime import date, timedelta
from pathlib import Path

from hedge_fund.data.client import FDClient
from hedge_fund.data.sessions import completed_through, session_closes
from hedge_fund.fund import Fund, load_spec
from hedge_fund.pipeline.stages import assess_fund

from baseline.run import Decision

LOOKBACK_DAYS = 14
THESIS_CHARS = 280


def make_decider(mandate: Path):
    def decide(universe: list[str]) -> Decision:
        fund = Fund(load_spec(mandate))
        benchmark = fund.spec.benchmark
        with FDClient() as data:
            end = completed_through()
            start = (date.fromisoformat(end) - timedelta(days=LOOKBACK_DAYS)).isoformat()
            as_of = max(session_closes(data, benchmark, start, end))
            record = assess_fund(fund, as_of, data, universe)
        best = {}
        for strategy in record.strategies:
            for signal in strategy.signals:
                if signal.reasoning and signal.value >= best.get(signal.ticker, (-2.0, ""))[0]:
                    best[signal.ticker] = (signal.value, signal.reasoning)
        theses = {t: reasoning[:THESIS_CHARS] for t, (_, reasoning) in best.items()}
        return Decision(record.final_weights, theses)

    return decide
