from baseline.guardrails import Order
from baseline.payload import build_run


def run(**over):
    args = dict(
        now="2026-01-05T14:30:12+00:00",
        model="test-model",
        llm_cost_cents=40,
        equity_cents=10_000_000,
        benchmark_cents=10_100_000,
        orders=[Order("AAA", "buy", 150_000), Order("BBB", "sell", 20_000)],
        theses={"AAA": "cheap and durable"},
    )
    return build_run(**{**args, **over})


def test_run_matches_the_paper_run_contract():
    payload = run()
    assert set(payload) == {
        "id",
        "runAt",
        "strategy",
        "model",
        "equityCents",
        "benchmarkSymbol",
        "benchmarkEquityCents",
        "llmCostCents",
        "proposals",
    }
    assert payload["id"] == "baseline-2026-01-05"
    assert payload["runAt"] == "2026-01-05T14:30:12+00:00"
    assert payload["benchmarkSymbol"] == "SPY"
    assert payload["equityCents"] == 10_000_000
    assert payload["benchmarkEquityCents"] == 10_100_000


def test_model_and_estimated_cost_are_recorded():
    payload = run()
    assert payload["model"] == "test-model"
    assert payload["llmCostCents"] == 40


def test_proposals_carry_integer_cents_and_thesis():
    first, second = run()["proposals"]
    assert set(first) == {"symbol", "side", "notionalCents", "thesis", "exitCondition"}
    assert first["notionalCents"] == 150_000
    assert isinstance(first["notionalCents"], int)
    assert first["thesis"] == "cheap and durable"
    assert first["exitCondition"]
    assert second["thesis"]
    assert second["side"] == "sell"


def test_a_run_with_no_orders_is_still_valid():
    assert run(orders=[])["proposals"] == []


class FakeSession:
    def __init__(self):
        self.calls = []

    def post(self, url, **kwargs):
        self.calls.append((url, kwargs))
        return self

    def raise_for_status(self):
        pass


def test_posts_the_run_with_a_bearer_token():
    from baseline.payload import post_run

    session = FakeSession()
    post_run("https://api.example.test", "tok", {"id": "x"}, session)
    url, kwargs = session.calls[0]
    assert url == "https://api.example.test/api/baseline/runs"
    assert kwargs["json"] == {"id": "x"}
    assert kwargs["headers"] == {"Authorization": "Bearer tok"}


class FakeGet:
    def __init__(self, payload):
        self.payload = payload
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append((url, kwargs))
        return self

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


def test_reads_the_remaining_llm_budget_with_the_token():
    from baseline.payload import remaining_cents

    session = FakeGet(
        {"month": "2026-01", "capCents": 2500, "spentCents": 700, "remainingCents": 1800}
    )
    assert remaining_cents("https://api.example.test/", "tok", session) == 1800
    url, kwargs = session.calls[0]
    assert url == "https://api.example.test/api/llm/budget"
    assert kwargs["headers"] == {"Authorization": "Bearer tok"}
