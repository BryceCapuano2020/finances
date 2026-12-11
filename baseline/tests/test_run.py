import pytest

from baseline.cost import BudgetExceeded
from baseline.run import Decision, Settings, execute

PLENTY = lambda: 10_000  # noqa: E731


class FakeBroker:
    def __init__(self, equity=10_000_000, held=None, spy=400.0):
        self._equity, self._held, self._spy = equity, held or {}, spy
        self.submitted = []

    def equity_cents(self):
        return self._equity

    def positions(self):
        return dict(self._held)

    def last_price(self, symbol):
        assert symbol == "SPY"
        return self._spy

    def submit(self, order):
        self.submitted.append(order)


def settings(tmp_path, **over):
    base = dict(
        universe=["AAPL", "MSFT", "NVDA"],
        analysts=3,
        model="test-model",
        max_run_usd=2.0,
        price_in=5.0,
        price_out=25.0,
        state_path=tmp_path / "state.json",
    )
    return Settings(**{**base, **over})


class Decider:
    def __init__(self, decision):
        self.decision = decision
        self.calls = 0

    def __call__(self, universe):
        self.calls += 1
        return self.decision


NOW = "2026-01-05T14:30:00+00:00"


def test_week_one_trades_and_reports(tmp_path):
    broker = FakeBroker()
    posted = []
    decide = Decider(Decision({"AAA": 0.5, "BBB": 0.1, "CCC": -0.2}, {"AAA": "good"}))
    execute(settings(tmp_path), broker, decide, posted.append, NOW, PLENTY)
    assert [(o.symbol, o.side, o.notional_cents) for o in broker.submitted] == [
        ("AAA", "buy", 2_000_000),
        ("BBB", "buy", 1_000_000),
    ]
    (run,) = posted
    assert run["equityCents"] == 10_000_000
    assert run["benchmarkEquityCents"] == 10_000_000
    assert [p["symbol"] for p in run["proposals"]] == ["AAA", "BBB"]


def test_benchmark_follows_spy_after_the_first_run(tmp_path):
    cfg = settings(tmp_path)
    decide = Decider(Decision({}, {}))
    execute(cfg, FakeBroker(spy=400.0), decide, lambda r: None, NOW, PLENTY)
    posted = []
    execute(
        cfg,
        FakeBroker(equity=10_300_000, spy=420.0),
        decide,
        posted.append,
        "2026-01-12T14:30:00+00:00",
        PLENTY,
    )
    assert posted[0]["benchmarkEquityCents"] == 10_500_000
    assert posted[0]["equityCents"] == 10_300_000


def test_over_budget_aborts_before_any_llm_call_or_order(tmp_path):
    broker = FakeBroker()
    decide = Decider(Decision({"AAA": 0.2}, {}))
    posted = []
    with pytest.raises(BudgetExceeded):
        execute(settings(tmp_path, max_run_usd=0.01), broker, decide, posted.append, NOW, PLENTY)
    assert decide.calls == 0
    assert broker.submitted == []
    assert posted == []


def test_shared_monthly_budget_below_the_estimate_aborts_first(tmp_path):
    broker = FakeBroker()
    decide = Decider(Decision({"AAA": 0.2}, {}))
    posted = []
    with pytest.raises(BudgetExceeded, match="monthly"):
        execute(settings(tmp_path), broker, decide, posted.append, NOW, lambda: 1)
    assert decide.calls == 0
    assert broker.submitted == []
    assert posted == []


def test_run_reports_the_estimated_cost_in_cents(tmp_path):
    posted = []
    cfg = settings(tmp_path)
    execute(cfg, FakeBroker(), Decider(Decision({}, {})), posted.append, NOW, PLENTY)
    assert posted[0]["model"] == "test-model"
    assert posted[0]["llmCostCents"] == 45


def test_state_is_saved_even_when_posting_fails(tmp_path):
    cfg = settings(tmp_path)

    def boom(_):
        raise RuntimeError("api down")

    with pytest.raises(RuntimeError):
        execute(cfg, FakeBroker(), Decider(Decision({"AAA": 0.1}, {})), boom, NOW, PLENTY)
    assert cfg.state_path.exists()


def test_sells_a_holding_the_fund_dropped(tmp_path):
    broker = FakeBroker(held={"ZZZ": 1_000_000})
    execute(settings(tmp_path), broker, Decider(Decision({}, {})), lambda r: None, NOW, PLENTY)
    assert [(o.symbol, o.side) for o in broker.submitted] == [("ZZZ", "sell")]
